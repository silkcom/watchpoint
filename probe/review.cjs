const path = require('node:path')
const { review } = require('../packages/playwright')

exports.review = (options, run) =>
  review(
    {
      desktop: path.join(
        __dirname,
        'build/Watchpoint.app/Contents/MacOS/Watchpoint',
      ),
      ...options,
    },
    run,
  )
