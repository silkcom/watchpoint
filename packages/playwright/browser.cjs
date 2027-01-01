// The viewer always runs in Chromium. Only the test browser varies.
const labels = new Map([
  ['chromium', 'Chromium'], ['firefox', 'Firefox'], ['webkit', 'WebKit'],
  ['chrome', 'Google Chrome'],
])

function browserTarget(name = 'chromium') {
  if (!labels.has(name))
    throw Error('Choose one browser: ' + [...labels.keys()].join(', '))
  const channel = name === 'chrome' ? 'chrome' : undefined
  const engine = channel ? 'chromium' : name
  const label = labels.get(name)
  return {
    name, channel, engine, label,
    async launch(playwright) {
      const driver = playwright[engine]
      if (driver?.name() !== engine) throw Error('Pass Playwright with ' + label + ' support')
      return driver.launch(engine === 'chromium'
        ? { channel, args: ['--use-mock-keychain'] }
        : {})
    },
  }
}

module.exports = { browserTarget }
