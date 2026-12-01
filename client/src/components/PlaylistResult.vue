<template>
  <div class="playlist search-card-result">
    <div class="image-container">
      <a class="img" :title="watchMessage" target="_blank" rel="nofollow noreferrer noopener" :href="playlist.url">
        <img :src="getPlaylistThumbnailUrl()" alt="" :class="{ error: thumbnailError }" @error="setThumbnailError()">

        <div class="behind-1"></div>
        <div class="behind-2"></div>
        <div class="behind-3"></div>

        <span class="videos-length">
          <svg width="10" height="13" viewBox="0 0 10 13" fill="none" xmlns="http://www.w3.org/2000/svg">
            <g fill="#212529" fill-rule="evenodd" clip-rule="evenodd" transform="translate(0.044 1.25) scale(0.25138)">
              <path d="M41.076 44.34c.523.726 1.053 1.447 1.577 2.146-4.907 3.769-10.42 7.28-16.248 9.911-1.523.688-2.983.087-3.519-1.49-1.816-5.345-3.239-10.727-4.385-18.609.99-.141 1.991-.273 2.984-.395-.059.353.099.717.444.931 5.747 3.561 11.918 6.466 18.329 7.73a.91.91 0 0 0 .818-.224" transform="translate(-17.758 -14.909)" />
              <path d="M38.323 23.359c.348-.961.697-1.9 1.035-2.777a99.3 99.3 0 0 1 16.266 8.833c2.087 1.401 1.799 3.065.808 4.161-4.23 4.681-8.918 9.117-13.801 12.918a258 258 0 0 1-1.583-2.128.93.93 0 0 0 .313-.685c.217-6.499-.467-13.107-2.509-19.726a.92.92 0 0 0-.529-.596" transform="translate(-17.758 -14.909)" />
              <path d="m21.473 36.042-2.976.27c-.795-6.151-.988-12.633-.385-19.038.151-1.604 1.371-2.616 2.874-2.311 6.413 1.304 12.574 3.193 18.356 5.614-.296.819-.632 1.775-.987 2.796a.92.92 0 0 0-.797.03c-6.062 3.039-11.64 7.137-15.85 12.032a.94.94 0 0 0-.235.607" transform="translate(-17.758 -14.909)" />
            </g>
          </svg>

          {{ videosLengthLabel }}
        </span>
      </a>
    </div>

    <div class="flex-grow-1">
      <h4>
        <strong>
          <a class="wrap-text" :title="watchMessage" target="_blank" rel="nofollow noreferrer noopener" :href="playlist.url">
            {{ playlist.displayName }}
          </a>
        </strong>
      </h4>

      <div class="small-separator mb-3"></div>

      <!-- eslint-disable vue/no-v-html -->
      <div class="description wrap-text mb-3" v-html="descriptionHTML" />
      <!-- eslint-enable -->

      <div class="metadata">
        <div>
          <label>{{ $gettext('Created by') }}</label>
          <ActorMiniature type="account" :actor="playlist.ownerAccount" />

          <span class="secondary-color ms-1">{{ $gettext('and updated on') }}</span>

          {{ updatedDate }}
        </div>

        <div>
          <label>{{ $gettext('In channel') }}</label>

          <ActorMiniature type="channel" :actor="playlist.videoChannel" />
        </div>

        <div class="mb-3">
          <label>{{ $gettext('On platform') }}</label>

          <a class="peertube-link" target="_blank" rel="nofollow noreferrer noopener" :href="platformUrl">{{ host }}</a>
        </div>
      </div>

      <div class="button-link-container">
        <a
          class="peertube-button peertube-primary-button peertube-button-link"
          target="_blank"
          rel="nofollow noreferrer noopener"
          :href="playlist.url"
        >
          {{ watchMessage }}
        </a>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
  import { defineComponent } from 'vue'

  import ActorMiniature from './ActorMiniature.vue'
  import { findAppropriateImage } from '@/shared/utils'

  export default defineComponent({
    components: {
      ActorMiniature
    },

    props: {
      playlist: Object
    },

    data () {
      return {
        thumbnailError: false,
        descriptionHTML: ''
      }
    },

    computed: {
      host () {
        const url = this.playlist.url

        return new URL(url).host
      },

      platformUrl () {
        const url = this.playlist.url

        const parsed = new URL(url)

        return parsed.protocol + '//' + parsed.host
      },

      windowWidth () {
        return window.innerWidth
      },

      updatedDate () {
        return new Date(this.playlist.updatedAt).toLocaleDateString()
      },

      watchMessage () {
        return this.$gettext('Watch the playlist on %{host}', { host: this.host })
      },

      videosLengthLabel () {
        return this.$ngettext('%{videosLength} video', '%{videosLength} videos', this.playlist.videosLength, {
          videosLength: this.playlist.videosLength
        })
      }
    },

    mounted () {
      this.lazyRenderMarkdown(this.playlist.description)
        .then(html => this.descriptionHTML = html)
        .catch(err => console.error('Error while rendering markdown', err))
    },

    methods: {
      setThumbnailError () {
        this.thumbnailError = true
      },

      getPlaylistThumbnailUrl () {
        if (Array.isArray(this.playlist.thumbnails) && this.playlist.thumbnails.length > 0) {
          return findAppropriateImage(this.playlist.thumbnails, 275).fileUrl
        }

        return this.playlist.thumbnailUrl
      }
    }
  })
</script>

<style lang="scss" scoped>
  @import "../scss/_variables";

  .playlist {
    .image-container {
      // For the videos length overlay
      .img {
        position: relative;
        display: inline-block;
      }

      .behind-1,
      .behind-2,
      .behind-3 {
        position: absolute;
        height: 100%;
        width: 100%;
        border-radius: 3px;
        border: 1px solid $beige-700;
      }

      .behind-1 {
        z-index: 3;
        left: 8px;
        width: calc(100% - 3px);
        top: 5px;
        background-color: $beige-400;
      }

      .behind-2 {
        z-index: 2;
        left: 14px;
        width: calc(100% - 3px);
        top: 11px;
        background-color: $beige-500;
        border: 1px solid $beige-700;
      }

      .behind-3 {
        z-index: 1;
        left: 20px;
        width: calc(100% - 4px);
        top: 17px;
        background-color: $beige-700;
      }

      img {
        width: 275px; // Sync it with the Vue method
        height: 147px;
        border-radius: 3px;
        position: relative;
        z-index: 10;

        &.error {
          border: 1px solid #E5E5E5;
        }
      }

      .videos-length {
        font-size: 0.875rem;

        position: absolute;
        right: 0;
        bottom: 0;
        z-index: 15;

        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 0 15px;
        height: 100%;

        background-color: rgba($beige-800, 0.8);

        font-weight: $font-semibold;

        border-top-right-radius: 3px;
        border-bottom-right-radius: 3px;
      }
    }
  }
</style>
