import {randomBytes} from 'node:crypto'
import {NextResponse,type NextRequest} from 'next/server'
import {contentPolicy} from './server/csp.mjs'

export function proxy(request:NextRequest){
 // The server renderer and the browser must see the same one-use script policy.
 const policy=contentPolicy(randomBytes(18).toString('base64'))
 const headers=new Headers(request.headers)
 headers.set('Content-Security-Policy',policy)
 const response=NextResponse.next({request:{headers}})
 response.headers.set('Content-Security-Policy',policy)
 return response
}

export const config={matcher:'/'}
