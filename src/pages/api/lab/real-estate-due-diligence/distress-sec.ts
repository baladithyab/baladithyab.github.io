import type { APIRoute } from 'astro'
import { edgeCache } from '@/lib/meeting-live-server'
import { getRuntimeEnv } from '@/lib/runtime-env'
import {
  handleDistressSecRequest,
  type DistressSecEnv,
} from '@/lib/site-study-distress-sec'

export const prerender = false

export const GET: APIRoute = ({ request }) =>
  handleDistressSecRequest(
    request,
    getRuntimeEnv<DistressSecEnv>(),
    edgeCache(),
  )
