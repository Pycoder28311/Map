import { publicConfigTag } from '@backendformat/shared'
import { describe, expect, it } from 'vitest'
import { readAppConfig } from '../src/lib/app-config'

const docWith = (html: string) => new DOMParser().parseFromString(`<!doctype html><html><head>${html}</head><body></body></html>`, 'text/html')
const OFF = { appName: 'App', email: false, google: false, turnstileSiteKey: null, securityLog: false, emailVerification: false, uploads: false, filesUrl: null, emailCodes: false }

describe('appConfig: the config the Worker writes into the page', () => {
  it('reads the tag the Worker writes (same function: publicConfigTag)', () => {
    const config = { appName: 'My </script> App', email: true, google: false, turnstileSiteKey: 'site', securityLog: true, emailVerification: true, uploads: true, filesUrl: '/api/files', emailCodes: true }
    expect(readAppConfig(docWith(publicConfigTag(config)))).toEqual(config)
  })

  it('no tag, bad JSON or a wrong shape → every optional feature off', () => {
    expect(readAppConfig(docWith(''))).toEqual(OFF)
    expect(readAppConfig(docWith('<script id="app-config" type="application/json">{nope</script>'))).toEqual(OFF)
    expect(readAppConfig(docWith('<script id="app-config" type="application/json">{"email":"yes"}</script>'))).toEqual(OFF)
  })
})
