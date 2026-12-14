# Runbook: deploy a producción (D1 + D2 + IA + fixes 044–046)

Servidor compartido Hostinger (`2.25.244.18`), proyecto `/opt/cotizapro-deploy`. Seguir la skill `hostinger-vps` §0 (coexistencia) en cada paso. Producción corre hoy `99519c6` (2026-10-13), comprobado por HTTP: `/api/ai/status` responde 404.

## 0. Lo que debe estar listo antes

| Qué | Quién | Nota |
|---|---|---|
| Rama con los commits aprobados (push) | Usuario | `feature/plataforma-motor-vitrina` |
| Ligas de Mercado Pago: `MP_LINK_STARTER`, `MP_LINK_PRO`, `MP_LINK_ENTERPRISE`, `MP_LINK_AI_PACK_200`, `MP_LINK_AI_PACK_1000` | Usuario | Solo `https://`; cualquier otro valor cuenta como no configurado |
| `SUPPORT_WHATSAPP_PHONE` | Usuario | Respaldo cuando una liga no está configurada |
| Acceso SSH de lectura habilitado para la sesión | Usuario | El clasificador de permisos lo bloqueó la última vez |

## 1. Solo lectura (no cambia nada)

```bash
ssh -o BatchMode=yes root@2.25.244.18 'cd /opt/cotizapro-deploy && docker compose ps; df -h / | tail -1; free -h | sed -n 2p; grep -oE "^[A-Z_]+=" .env | sort'
ssh -o BatchMode=yes root@2.25.244.18 'docker exec -i cotizapro-deploy-cotizapro-db-1 psql -U postgres -d postgres -tAc "select version from supabase_migrations.schema_migrations order by 1 desc limit 8; select extname from pg_extension where extname in ('"'"'pg_trgm'"'"','"'"'pgcrypto'"'"');"'
ssh -o BatchMode=yes root@2.25.244.18 'docker exec ollama ollama list; docker inspect cotizapro-deploy-cotizapro-web-1 --format "{{json .NetworkSettings.Networks}}" | tr , "\n" | grep -o "\"[a-z_-]*_default\""'
```

Debe confirmar: última migración aplicada (se espera 040), `pg_trgm` y `pgcrypto` disponibles, `gemma3:4b` en Ollama, y `cotizapro-web` en `tokenpass-deploy_default` (para resolver `ollama`).

### Revisión de filas cruzadas (todas deben dar 0 antes de 044 y 045)

```sql
SELECT count(*) FROM quotes q JOIN clients c ON c.id = q.client_id WHERE c.organization_id <> q.organization_id;
SELECT count(*) FROM work_events w JOIN clients c ON c.id = w.client_id WHERE c.organization_id <> w.organization_id;
SELECT count(*) FROM work_events w JOIN quotes q ON q.id = w.quote_id WHERE q.organization_id <> w.organization_id;
SELECT count(*) FROM work_events w JOIN profiles p ON p.id = w.assigned_to WHERE p.organization_id IS DISTINCT FROM w.organization_id;
SELECT count(*) FROM follow_up_reminders r JOIN clients c ON c.id = r.client_id WHERE c.organization_id <> r.organization_id;
SELECT count(*) FROM follow_up_reminders r JOIN quotes q ON q.id = r.related_quote_id WHERE q.organization_id <> r.organization_id;
```

Si alguna da más de 0: detenerse. Los triggers no rompen esas filas, pero la liga pública de esas cotizaciones seguiría mostrando datos de otra empresa; se corrigen a mano antes de seguir.

## 2. Foto de "antes" y respaldos

1. Smoke de **todos** los dominios de **todos** los proyectos (skill §0, paso 3). Guardar la salida.
2. Respaldos con fecha:

   ```bash
   ssh root@2.25.244.18 'D=$(date -u +%Y%m%d-%H%M); /opt/bin/cotizapro-backup.sh && tar czf /opt/backups/cotizapro-code-$D.tgz -C /opt cotizapro cotizapro-deploy --exclude=volumes && docker tag cotizapro-web:latest cotizapro-web-rollback:$D'
   ```

## 3. Migraciones (una por una, cada una en su transacción y registrada)

Orden: `041_public_quote_share`, `042_billing_superadmin`, `043_ai_credits`, `044_quote_client_same_org`, `045_org_refs_same_org`, `046_quote_sequences`.

```bash
for m in 041_public_quote_share 042_billing_superadmin 043_ai_credits 044_quote_client_same_org 045_org_refs_same_org 046_quote_sequences; do
  v=${m%%_*}
  (echo "begin;"; cat apps/web/supabase/migrations/$m.sql; echo "insert into supabase_migrations.schema_migrations (version,name) values ('$v','$m') on conflict do nothing; commit;") \
    | ssh root@2.25.244.18 'docker exec -i cotizapro-deploy-cotizapro-db-1 psql -U postgres -d postgres -v ON_ERROR_STOP=1' || break
done
```

Si una falla, el `begin` la revierte completa y el ciclo se detiene: corregir antes de continuar.

## 4. Configuración

### 4.1 `.env` de `cotizapro-web` (escribir conservando el inode; nunca imprimir valores)

| Variable | Valor |
|---|---|
| `AI_BASE_URL` | `http://ollama:11434/v1` (es el valor por defecto; dejarlo explícito) |
| `AI_MODEL` | `gemma3:4b` |
| `AI_LIMITS_ENFORCED` | `true` |
| `MP_LINK_*` (5) | Ligas de la sección 0 |
| `SUPPORT_WHATSAPP_PHONE` | Teléfono de soporte |

Confirmar que el compose pasa esas variables a `cotizapro-web`.

### 4.2 Secreto del cron en la base (042 valida el hash; el cron no usa service role)

```bash
ssh root@2.25.244.18 'cd /opt/cotizapro-deploy && H=$(grep -E "^CRON_SECRET=" .env | cut -d= -f2- | tr -d "\n" | sha256sum | cut -d" " -f1) && docker exec -i cotizapro-deploy-cotizapro-db-1 psql -U postgres -d postgres -v ON_ERROR_STOP=1 -c "insert into public.platform_settings (key, value) values ('"'"'cron_key_sha256'"'"', '"'"'$H'"'"') on conflict (key) do update set value = excluded.value"'
```

El `CRON_SECRET` debe tener 32 caracteres o más (`cron_key_valid` lo exige).

### 4.3 GoTrue (`cotizapro-auth`): confirmación de correo y plantillas en español

| Variable | Valor |
|---|---|
| `GOTRUE_MAILER_AUTOCONFIRM` | `false` |
| `GOTRUE_URI_ALLOW_LIST` | agregar `https://cotizapro.mariobustos.io/auth/confirm**` y `https://cotizapro.mariobustos.io/auth/reset-password` |
| `GOTRUE_MAILER_TEMPLATES_CONFIRMATION` | `http://cotizapro-web:3000/email-templates/confirmacion.html` |
| `GOTRUE_MAILER_TEMPLATES_RECOVERY` | `http://cotizapro-web:3000/email-templates/recuperar.html` |
| `GOTRUE_MAILER_TEMPLATES_EMAIL_CHANGE` | `http://cotizapro-web:3000/email-templates/cambio-correo.html` |
| `GOTRUE_MAILER_SUBJECTS_CONFIRMATION` | `Confirma tu correo en CotizaPro` |
| `GOTRUE_MAILER_SUBJECTS_RECOVERY` | `Restablece tu contraseña de CotizaPro` |
| `GOTRUE_MAILER_SUBJECTS_EMAIL_CHANGE` | `Confirma tu nuevo correo en CotizaPro` |

Las plantillas se sirven sin sesión desde `public/email-templates/` (`/email-templates` está en las rutas públicas). Aplicar con `docker compose up -d --no-deps cotizapro-auth` **después** del paso 5, para que las plantillas ya existan.

## 5. Código y build

```bash
git archive HEAD | ssh root@2.25.244.18 'rm -rf /tmp/cotizapro-src && mkdir /tmp/cotizapro-src && tar -x -C /tmp/cotizapro-src'
ssh root@2.25.244.18 'rsync -a --delete --exclude .env /tmp/cotizapro-src/ /opt/cotizapro/ && cd /opt/cotizapro-deploy && setsid nohup sh -c "docker compose build cotizapro-web && docker compose up -d --no-deps cotizapro-web" > /tmp/cotizapro-deploy.log 2>&1 &'
```

## 6. Cron

En `/etc/cron.d/cotizapro`, descomentar la línea de recordatorios y agregar la de avisos de cobro (`/api/cron/billing-notices`), con el mismo patrón de `/opt/bin/cotizapro-reminders.sh` (POST con `Authorization: Bearer $CRON_SECRET` leído del `.env` sin eco).

## 7. Verificación posterior

| Prueba | Esperado |
|---|---|
| `GET /api/ai/status` | 200 con `available: true` |
| `GET /api/dev/fake-ai/v1/models` | 404 |
| `GET /email-templates/confirmacion.html` | 200 `text/html` |
| Registro nuevo por la UI | Llega correo en español; la liga lleva a `/onboarding` con la empresa prellenada |
| Inicio de sesión demo y creación de cotización | 201 con folio nuevo |
| Cron manual de recordatorios y de avisos | 200 `success: true` |
| Smoke de todos los dominios de todos los proyectos | Igual que en el paso 2 |

## 8. Reversa

```bash
ssh root@2.25.244.18 'cd /opt/cotizapro-deploy && docker tag cotizapro-web-rollback:<fecha> cotizapro-web:latest && docker compose up -d --no-deps cotizapro-web'
```

Las migraciones 041–046 solo agregan objetos y triggers; la versión anterior del código no los usa. Para volver a la base anterior: restaurar el `pg_dump` del paso 2.

## 9. Después

- Actualizar el inventario del servidor (§4.4, §5 cron, bitácora §8).
- Correr `ai:eval` con mensajes reales anonimizados antes de anunciar las funciones de IA.
