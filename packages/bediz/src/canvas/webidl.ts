import { matrixFromInit } from '../../vendor/geometry.cjs'

// The native binding attaches call context after V8 records the original error.
export function invalid(prefix: string, message: string): never {
  const error = new TypeError(message)
  void error.stack
  Object.defineProperty(error, 'message', {
    value: prefix + message,
    enumerable: true,
    configurable: true,
    writable: true,
  })
  throw error
}

export function requireArgs(prefix: string, count: number, expected: number) {
  if (count < expected)
    invalid(prefix, `${expected} argument${expected === 1 ? '' : 's'} required, but only ${count} present.`)
}

// Conversion can run arbitrary user code. Leave exceptions from user methods intact.
function primitive(value: unknown, hint: 'number' | 'string', prefix: string): unknown {
  if (Object(value) !== value) return value
  const object = value as Record<PropertyKey, unknown>
  const custom = object[Symbol.toPrimitive]
  if (custom != null) {
    if (typeof custom !== 'function') {
      const describe = (v: unknown) => {
        if (typeof v === 'function') return Function.prototype.toString.call(v)
        if (Array.isArray(v)) return '[object Array]'
        if (v !== null && typeof v === 'object') {
          const name = Object.getPrototypeOf(v)?.constructor?.name
          return name ? `#<${name}>` : '[object Object]'
        }
        return String(v)
      }
      invalid(
        prefix,
        `'${describe(custom)}' returned for property 'Symbol(Symbol.toPrimitive)' of object '${describe(value)}' is not a function`,
      )
    }
    const result = custom.call(value, hint)
    if (Object(result) !== result) return result
  } else {
    const keys = hint === 'number' ? ['valueOf', 'toString'] : ['toString', 'valueOf']
    for (const key of keys) {
      const method = object[key]
      if (typeof method === 'function') {
        const result = method.call(value)
        if (Object(result) !== result) return result
      }
    }
  }
  invalid(prefix, 'Cannot convert object to primitive value')
}

export function numeric(value: unknown, prefix: string) {
  const v = primitive(value, 'number', prefix)
  if (typeof v === 'bigint') invalid(prefix, 'Cannot convert a BigInt value to a number')
  if (typeof v === 'symbol') invalid(prefix, 'Cannot convert a Symbol value to a number')
  return Number(v)
}

export function domString(value: unknown, prefix: string) {
  const v = primitive(value, 'string', prefix)
  if (typeof v === 'symbol') invalid(prefix, 'Cannot convert a Symbol value to a string')
  return String(v)
}

export function finite(value: unknown, prefix: string) {
  const n = numeric(value, prefix)
  if (!Number.isFinite(n)) invalid(prefix, 'The provided double value is non-finite.')
  return n
}

export function matrixArgs(args: unknown[]) {
  const prefix = "Failed to execute 'setTransform' on 'CanvasRenderingContext2D': "
  if (args.length >= 6) return args.slice(0, 6).map((v) => numeric(v, prefix))
  return matrixDictionary(args.length ? args[0] : undefined, prefix, false)
}

export function matrixDictionary(init: unknown, prefix: string, only2D: boolean) {
  const name = only2D ? 'DOMMatrix2DInit' : 'DOMMatrixInit'
  if (init != null && Object(init) !== init) invalid(prefix, `The provided value is not of type '${name}'.`)
  const dict: Record<string, unknown> = Object.create(null)
  if (init != null) {
    const obj = init as Record<string, unknown>
    for (const key of [
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'm11',
      'm12',
      'm21',
      'm22',
      'm41',
      'm42',
      'is2D',
      'm13',
      'm14',
      'm23',
      'm24',
      'm31',
      'm32',
      'm33',
      'm34',
      'm43',
      'm44',
    ]) {
      if (only2D && key === 'is2D') break
      const value = obj[key]
      if (value === undefined) continue
      if (key === 'is2D') {
        dict[key] = Boolean(value)
        continue
      }
      const type = key.length === 1 || /^m[124][12]$/.test(key) ? 'DOMMatrix2DInit' : 'DOMMatrixInit'
      dict[key] = numeric(value, `${prefix}Failed to read the '${key}' property from '${type}': `)
    }
  }
  try {
    const { values: m } = matrixFromInit(dict, '')
    return [m[0], m[1], m[4], m[5], m[12], m[13]]
  } catch (e) {
    if (e instanceof TypeError) invalid(prefix, e.message)
    throw e
  }
}
