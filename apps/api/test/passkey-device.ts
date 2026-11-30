// A software passkey (WebAuthn authenticator) for tests: makes real registration and sign-in
// responses (P-256 key, "none" attestation), so the passkey plugin verifies them exactly like a phone's.

const enc = new TextEncoder()

export const b64url = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    out.set(p, i)
    i += p.length
  }
  return out
}

const sha256 = async (data: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', data))

// --- the smallest CBOR encoder the attestation object needs (ints, text, bytes, maps) ---
type Cbor = number | string | Uint8Array | Map<Cbor, Cbor>
function head(major: number, n: number): Uint8Array {
  if (n < 24) return new Uint8Array([(major << 5) | n])
  if (n < 256) return new Uint8Array([(major << 5) | 24, n])
  if (n < 65536) return new Uint8Array([(major << 5) | 25, n >> 8, n & 255])
  return new Uint8Array([(major << 5) | 26, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])
}
function cbor(v: Cbor): Uint8Array {
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v)
  if (typeof v === 'string') {
    const b = enc.encode(v)
    return concat(head(3, b.length), b)
  }
  if (v instanceof Uint8Array) return concat(head(2, v.length), v)
  const parts: Uint8Array[] = [head(5, v.size)]
  for (const [k, val] of v) parts.push(cbor(k), cbor(val))
  return concat(...parts)
}

/** WebCrypto's ECDSA signature (r||s) as the DER sequence WebAuthn uses */
function derSignature(raw: Uint8Array) {
  const int = (b: Uint8Array) => {
    let i = 0
    while (i < b.length - 1 && b[i] === 0) i++
    let v = b.slice(i)
    if (v[0]! & 0x80) v = concat(new Uint8Array([0]), v)
    return concat(new Uint8Array([0x02, v.length]), v)
  }
  const body = concat(int(raw.slice(0, 32)), int(raw.slice(32)))
  return concat(new Uint8Array([0x30, body.length]), body)
}

const FLAG_UP = 0x01 // user present
const FLAG_UV = 0x04 // user verified (biometric / PIN)
const FLAG_AT = 0x40 // attested credential data included

export class PasskeyDevice {
  readonly credentialId = crypto.getRandomValues(new Uint8Array(16))
  private keys!: CryptoKeyPair
  private counter = 0

  constructor(
    private rpId = 'localhost',
    private origin = 'http://localhost:8787',
    /** false = a device that skips the biometric/PIN (the server must refuse it) */
    private userVerified = true,
  ) {}

  get id() {
    return b64url(this.credentialId)
  }

  private flags(extra = 0) {
    return FLAG_UP | (this.userVerified ? FLAG_UV : 0) | extra
  }

  private clientData(type: string, challenge: string, origin = this.origin) {
    return enc.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  }

  /** The response to the options from /passkey/generate-register-options */
  async register(options: { challenge: string }) {
    this.keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
    const raw = new Uint8Array((await crypto.subtle.exportKey('raw', this.keys.publicKey)) as ArrayBuffer)
    const cose = cbor(
      new Map<Cbor, Cbor>([
        [1, 2], // kty: EC2
        [3, -7], // alg: ES256
        [-1, 1], // crv: P-256
        [-2, raw.slice(1, 33)], // x
        [-3, raw.slice(33, 65)], // y
      ]),
    )
    const authData = concat(
      await sha256(enc.encode(this.rpId)),
      new Uint8Array([this.flags(FLAG_AT)]),
      new Uint8Array([0, 0, 0, 0]), // sign count
      new Uint8Array(16), // AAGUID (zeros, like Apple devices)
      new Uint8Array([0, this.credentialId.length]),
      this.credentialId,
      cose,
    )
    const attestationObject = cbor(
      new Map<Cbor, Cbor>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', authData],
      ]),
    )
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      authenticatorAttachment: 'platform',
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64url(this.clientData('webauthn.create', options.challenge)),
        attestationObject: b64url(attestationObject),
        transports: ['internal'],
      },
    }
  }

  /** The response to the options from /passkey/generate-authenticate-options */
  async signIn(options: { challenge: string }, { origin = this.origin }: { origin?: string } = {}) {
    this.counter++
    const authData = concat(
      await sha256(enc.encode(this.rpId)),
      new Uint8Array([this.flags()]),
      new Uint8Array([0, 0, 0, this.counter]),
    )
    const clientDataJSON = this.clientData('webauthn.get', options.challenge, origin)
    const signed = concat(authData, await sha256(clientDataJSON))
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.keys.privateKey, signed))
    return {
      id: this.id,
      rawId: this.id,
      type: 'public-key',
      authenticatorAttachment: 'platform',
      clientExtensionResults: {},
      response: {
        clientDataJSON: b64url(clientDataJSON),
        authenticatorData: b64url(authData),
        signature: b64url(derSignature(sig)),
      },
    }
  }
}
