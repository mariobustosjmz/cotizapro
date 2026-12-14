import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createServerClient } from '@/lib/supabase/server'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { safeNextPath } from '@/lib/auth/safe-next'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string; next?: string }>
}) {
  const params = await searchParams
  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()

  const next = safeNextPath(params.next)

  if (user) {
    redirect(next ?? '/dashboard')
  }

  async function login(formData: FormData) {
    'use server'

    const email = formData.get('email') as string
    const password = formData.get('password') as string
    const nextPath = safeNextPath(formData.get('next'))

    const supabase = await createServerClient()
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      redirect(`/login?error=invalid-credentials${nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''}`)
    }

    redirect(nextPath ?? '/dashboard')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <Link href="/" className="text-3xl font-bold text-blue-600">
            CotizaPro
          </Link>
          <h2 className="mt-6 text-3xl font-bold text-gray-900">
            Inicia sesión en tu cuenta
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            O{' '}
            <Link href="/signup" className="font-medium text-blue-600 hover:text-blue-500">
              crea una cuenta gratis
            </Link>
          </p>
        </div>

        {params.success === 'check-email' && (
          <div className="rounded-md bg-green-50 p-4">
            <p className="text-sm font-medium text-green-800">
              {next?.startsWith('/invite/')
                ? 'Cuenta creada. Confirma tu correo y luego inicia sesión para unirte al equipo.'
                : 'Cuenta creada. Te enviamos un correo: ábrelo y confirma tu cuenta para continuar.'}
            </p>
          </div>
        )}
        {params.success === 'email-confirmed' && (
          <div className="rounded-md bg-green-50 p-4">
            <p className="text-sm font-medium text-green-800">
              Correo confirmado. Inicia sesión para continuar.
            </p>
          </div>
        )}
        {params.success === 'password-reset' && (
          <div className="rounded-md bg-green-50 p-4">
            <p className="text-sm font-medium text-green-800">
              Contraseña actualizada. Inicia sesión con tu nueva contraseña.
            </p>
          </div>
        )}

        {params.error && (
          <div className="rounded-md bg-red-50 p-4">
            <p className="text-sm font-medium text-red-800">
              {params.error === 'invalid-credentials'
                ? 'Correo o contraseña incorrectos. Intenta de nuevo.'
                : 'Ocurrió un error. Intenta de nuevo.'}
            </p>
          </div>
        )}

        <form action={login} className="mt-8 space-y-6">
          {next && <input type="hidden" name="next" value={next} />}
          <div className="space-y-4 rounded-md">
            <div>
              <Label htmlFor="email">Correo electrónico</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="tu@email.com"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                placeholder="••••••••"
                className="mt-1"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="text-sm">
              <Link
                href="/forgot-password"
                className="font-medium text-blue-600 hover:text-blue-500"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
          </div>

          <Button type="submit" className="w-full">
            Iniciar Sesión
          </Button>
        </form>

        <div className="text-center text-sm text-gray-600">
          <p>
            Al iniciar sesión, aceptas nuestros{' '}
            <Link href="/terminos" className="text-blue-600 hover:text-blue-500">
              Términos de Servicio
            </Link>{' '}
            y{' '}
            <Link href="/privacidad" className="text-blue-600 hover:text-blue-500">
              Política de Privacidad
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
