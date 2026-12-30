// Never serialize pages, request objects or arbitrary object graphs.
function value(input) {
  if (input === null || typeof input === 'boolean' || Number.isFinite(input))
    return JSON.stringify(input)
  return 'unavailable'
}

function assertions(expect, describe, pending) {
  return (role, actual, description) => {
    const label = describe(role, description ?? 'Assertion')
    function wrap(matchers, prefix) {
      return new Proxy(matchers, {
        get(target, name) {
          const match = target[name]
          if (['not', 'resolves', 'rejects'].includes(name))
            return wrap(match, prefix + name + '.')
          if (typeof match !== 'function' || typeof name !== 'string')
            return match
          return (...args) => {
            const supported = [
              'toBe',
              'toEqual',
              'toStrictEqual',
              'toContain',
              'toBeGreaterThan',
              'toBeLessThan',
              'toHaveText',
              'toHaveCount',
              'toHaveValue',
            ].includes(name)
            const details = supported
              ? 'expected ' + value(args[0]) + ', observed ' + value(actual)
              : 'unsupported matcher, expected unavailable, observed unavailable'
            const record = (status) =>
              pending.push(
                status + ' ' + label + ' (' + prefix + name + '): ' + details,
              )
            const pass = (result) => {
              record('PASS')
              return result
            }
            const fail = (error) => {
              record('FAIL')
              throw error
            }
            try {
              const result = match.apply(target, args)
              return result?.then ? result.then(pass, fail) : pass(result)
            } catch (error) {
              return fail(error)
            }
          }
        },
      })
    }
    return wrap(expect(actual, description), '')
  }
}
module.exports = { assertions }
