import { isDevInstance } from './server/helpers/core-utils'

if (isDevInstance()) {
  require('source-map-support').install()
}

import bodyParser from 'body-parser'
import express from 'express'
import cors from 'cors'
import morgan from 'morgan'
import qs from 'qs'
import { apiRouter } from './server/controllers/api'
import { logger } from './server/helpers/logger'
import { API_VERSION, CONFIG, getWebserverUrl } from './server/initializers/constants'
import { IndexationScheduler } from './server/lib/schedulers/indexation-scheduler'
import { BrokenHostsRecheckScheduler } from './server/lib/schedulers/broken-hosts-recheck-scheduler'
import { join } from 'path'
import { readFile } from 'fs-extra'
import { getConfig } from './server/controllers/api/config'
import { imagesProxyRouter } from './server/controllers/images-proxy'
import { IMAGES_PROXY_ROUTE, initImagesProxyUrls } from './server/lib/images-proxy/images-proxy-url'

const app = express()
const url = getWebserverUrl()

initImagesProxyUrls()

// Default qs arrayLimit (20) is too low for filters like tagsOneOf/languageOneOf that can hold more values
app.set('query parser', (str: string) => qs.parse(str, { arrayLimit: 500 }))

app.use(morgan('combined', {
  stream: { write: logger.info.bind(logger) }
}))

app.use(bodyParser.json({
  type: [ 'application/json', 'application/*+json' ],
  limit: '500kb'
}))
app.use(bodyParser.urlencoded({ extended: false }))

app.use((req, res, next) => {
  Object.defineProperty(req, 'query', { ...Object.getOwnPropertyDescriptor(req, 'query'), value: req.query, writable: true })
  next()
})

// ----------- Views, routes and static files -----------

app.use(cors())

const apiRoute = '/api/' + API_VERSION
app.use(apiRoute, apiRouter)

if (CONFIG.IMAGES_PROXY.ENABLED) app.use(IMAGES_PROXY_ROUTE, imagesProxyRouter)

// Static client files
app.use('/img/', express.static(join(__dirname, '../client/dist/img'), { maxAge: '30d' }))
app.use('/assets/', express.static(join(__dirname, '../client/dist/assets'), { maxAge: '30d' }))
app.use('/theme/', express.static(join(__dirname, './themes'), { maxAge: '30d' }))

app.use('/opensearch.xml', async function (req, res) {
  const data = `<?xml version="1.0" encoding="UTF-8" ?>
  <OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/" xmlns:moz="http://www.mozilla.org/2006/browser/search/">
    <ShortName>${CONFIG.SEARCH_INSTANCE.NAME}</ShortName>
    <Description>${CONFIG.SEARCH_INSTANCE.DESCRIPTION}</Description>
    <Image height="64" width="64" type="image/png">${url}/img/favicon.png</Image>
    <Language>*</Language>
    <Tags>peertube video</Tags>
    <Url type="text/html" method="get" rel="results" template="${url}/search?search={searchTerms}&amp;page={startPage?}"/>
    <Url type="application/opensearchdescription+xml" rel="self" template="${url}/opensearch.xml"/>
    <Query role="example" searchTerms="peertube"/>
    <SyndicationRight>open</SyndicationRight>
    <AdultContent>true</AdultContent>
    <InputEncoding>UTF-8</InputEncoding>
    <OutputEncoding>UTF-8</OutputEncoding>
    <Developer>Framasoft: contact.framasoft.org</Developer>
  </OpenSearchDescription>`

  return res.type('application/xml').send(data).end()
})

let indexHTML: string

app.use(async function (req, res) {
  res.set('Content-Type', 'text/html; charset=UTF-8')

  if (indexHTML) return res.send(indexHTML)

  let bufferCSS: Buffer | undefined
  if (CONFIG.SEARCH_INSTANCE.THEME !== 'default') {
    try {
      bufferCSS = await readFile(join(__dirname, 'themes', CONFIG.SEARCH_INSTANCE.THEME, 'index.css'))
    } catch (err) {
      logger.error({ err }, 'Cannot fetch CSS theme.')
    }
  }

  const title = CONFIG.SEARCH_INSTANCE.NAME
  const description = CONFIG.SEARCH_INSTANCE.DESCRIPTION
  const styleCSS = bufferCSS
    ? `<style type="text/css">${bufferCSS.toString()}</style>`
    : ''

  // Stringify the JSON object, and then stringify the string object so we can inject it into the HTML
  const config = getConfig()
  const serverConfigString = JSON.stringify(JSON.stringify(config))
  const configJS = `<script type="application/javascript">window.PeerTubeServerConfig = ${serverConfigString}</script>`

  const tags = `
  <title>${title}</title>
  <meta name="description" content="${description}">

  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${url}/img/card-opengraph.png">
  <meta property="og:site_name" content="${title}">

  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@joinpeertube">
  <meta name="twitter:creator" content="@chocobozzz">
  <meta name="twitter:title" content="${title}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${url}/img/card-opengraph.png">

  <link rel="search" type="application/opensearchdescription+xml" title="${title}" href="${url}/opensearch.xml" />

  ${styleCSS}
  ${configJS}`

  const buffer = await readFile(join(__dirname, '../client/dist/index.html'))

  let html = buffer.toString()
  html = html.replace('</head>', tags + '</head>')

  // Prevent caching a not ready yet configuration (because the indexer did not have time to run)
  if (config.indexedHostsCount !== 0) {
    indexHTML = html
  }

  return res.send(html)
})

// ----------- Errors -----------

// Catch 404 and forward to error handler
app.use(function (req, res, next) {
  const err = new Error('Not Found') as any
  err.status = 404
  next(err)
})

app.use(function (err, req, res, next) {
  let error = 'Unknown error.'
  if (err) {
    error = err.stack || err.message || err
  }

  logger.error({ err: error }, 'Error in controller.')
  return res.status(err.status || 500).end()
})

// ----------- Run -----------

app.listen(CONFIG.LISTEN.PORT, async error => {
  if (error) throw error

  logger.info('Server listening on port %d', CONFIG.LISTEN.PORT)

  try {
    await IndexationScheduler.Instance.initIndexes()
  } catch (err) {
    logger.error(err, 'Cannot init indexes.')
    process.exit(-1)
  }

  IndexationScheduler.Instance.enable()
  BrokenHostsRecheckScheduler.Instance.enable()

  IndexationScheduler.Instance.execute()
    .catch(err => logger.error(err, 'Cannot run video indexer'))
})
