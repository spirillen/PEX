# Application behind search.joinpeertube.org

## Dev

```terminal
$ pnpm install --frozen-lockfile
```

Indexes in Meilisearch are automatically created by PeerTube at startup.

Run simultaneously (for example with 3 terminals):

```terminal
$ pnpm tsc -w
```

```terminal
$ node dist/server
```

```
$ cd client && pnpm dev
```

Then open http://localhost:8080.

### Add locale

Add the locale in `client/src/main.ts` and `client/gettext.config.js` and run `pnpm i18n:update`.

## Production

### Installation

Install dependencies:
  * NodeJS >= 22.12
  * [pnpm](https://pnpm.io/installation) (or enable it with `corepack enable`)
  * MeiliSearch

```terminal
$ git clone https://framagit.org/framasoft/peertube/search-index.git /var/www/peertube-search-index
$ cd /var/www/peertube-search-index
$ pnpm install --frozen-lockfile
$ pnpm build
$ cp config/default.yaml config/production.yaml
$ vim config/production.yaml
$ NODE_ENV=production NODE_CONFIG_DIR=/var/www/peertube-search-index/config node dist/server.js
```

### Upgrade

```
cd /var/www/peertube-search-index && \
  git pull origin master && \
  pnpm install --frozen-lockfile && \
  pnpm build && \
  sudo systemctl restart peertube-search-index.service
```
