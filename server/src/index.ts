import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import express, { type Request, type Response } from 'express'

const currentDirectory = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(currentDirectory, '..', '.env') })

const app = express()
const port = 3000
const stateCookieName = 'pinterest_oauth_state'
const stateLifetimeMs = 10 * 60 * 1000
const pendingStates = new Map<string, number>()

app.disable('x-powered-by')

type PinterestConfig = {
  clientId: string
  clientSecret: string
  redirectUri: string
}

function configuredValue(name: keyof NodeJS.ProcessEnv) {
  const value = process.env[name]?.trim()
  return value && !value.startsWith('REPLACE_WITH_') ? value : undefined
}

function getPinterestConfig(): PinterestConfig | undefined {
  const clientId = configuredValue('PINTEREST_CLIENT_ID')
  const clientSecret = configuredValue('PINTEREST_CLIENT_SECRET')
  const redirectUri = configuredValue('PINTEREST_REDIRECT_URI')

  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : undefined
}

function clearExpiredStates() {
  const now = Date.now()
  for (const [state, expiresAt] of pendingStates) {
    if (expiresAt <= now) pendingStates.delete(state)
  }
}

function readCookie(request: Request, name: string) {
  const cookieHeader = request.headers.cookie
  if (!cookieHeader) return undefined

  return cookieHeader.split(';').map((item) => item.trim()).find((item) => item.startsWith(`${name}=`))?.slice(name.length + 1)
}

function statesMatch(receivedState: string, cookieState: string) {
  const received = Buffer.from(receivedState)
  const cookie = Buffer.from(cookieState)
  return received.length === cookie.length && crypto.timingSafeEqual(received, cookie)
}

function clearStateCookie(response: Response) {
  response.setHeader('Set-Cookie', `${stateCookieName}=; HttpOnly; SameSite=Lax; Path=/auth/pinterest; Max-Age=0`)
}

function sendSafeError(response: Response, status: number, message: string) {
  response.status(status).setHeader('Cache-Control', 'no-store').json({ error: message })
}

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.get('/auth/pinterest', (_request, response) => {
  const config = getPinterestConfig()
  if (!config) {
    sendSafeError(response, 503, 'Pinterest OAuth is not configured. Add the required server environment variables after app approval.')
    return
  }

  clearExpiredStates()
  const state = crypto.randomBytes(32).toString('base64url')
  pendingStates.set(state, Date.now() + stateLifetimeMs)
  response.setHeader('Set-Cookie', `${stateCookieName}=${state}; HttpOnly; SameSite=Lax; Path=/auth/pinterest; Max-Age=600`)

  const authorizationUrl = new URL('https://www.pinterest.com/oauth/')
  authorizationUrl.searchParams.set('client_id', config.clientId)
  authorizationUrl.searchParams.set('redirect_uri', config.redirectUri)
  authorizationUrl.searchParams.set('response_type', 'code')
  authorizationUrl.searchParams.set('scope', 'boards:read,pins:write')
  authorizationUrl.searchParams.set('state', state)

  response.redirect(302, authorizationUrl.toString())
})

app.get('/auth/pinterest/callback', async (request, response) => {
  response.setHeader('Cache-Control', 'no-store')
  clearExpiredStates()

  const state = typeof request.query.state === 'string' ? request.query.state : undefined
  const code = typeof request.query.code === 'string' ? request.query.code : undefined
  const cookieState = readCookie(request, stateCookieName)
  const expiresAt = state ? pendingStates.get(state) : undefined

  if (!state || !cookieState || !expiresAt || expiresAt <= Date.now() || !statesMatch(state, cookieState)) {
    if (state) pendingStates.delete(state)
    clearStateCookie(response)
    sendSafeError(response, 400, 'The Pinterest authorization request could not be verified. Please try connecting again.')
    return
  }

  pendingStates.delete(state)
  clearStateCookie(response)

  if (!code) {
    sendSafeError(response, 400, 'Pinterest did not return an authorization code. Please try again.')
    return
  }

  const config = getPinterestConfig()
  if (!config) {
    sendSafeError(response, 503, 'Pinterest OAuth cannot complete until the server credentials are configured after app approval.')
    return
  }

  try {
    const basicCredentials = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')
    const tokenResponse = await fetch('https://api.pinterest.com/v5/oauth/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicCredentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.redirectUri,
      }),
    })

    // Do not parse, store, log, or send token values to the browser in this foundation.
    if (!tokenResponse.ok) {
      sendSafeError(response, 502, 'Pinterest could not complete authorization. Please try again later.')
      return
    }

    response.json({ status: 'authorized', message: 'Pinterest authorization completed. Secure token storage is not configured yet, so no credentials were saved.' })
  } catch {
    sendSafeError(response, 502, 'Pinterest authorization is temporarily unavailable. Please try again later.')
  }
})

app.listen(port, () => {
  console.log(`PinCraft server listening on http://localhost:${port}`)
})
