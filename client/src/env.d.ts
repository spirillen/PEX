/// <reference types="vite/client" />

import { Router, RouteLocation } from 'vue-router'
import { Language } from 'vue3-gettext'

declare module '@vue/runtime-core' {
  interface ComponentCustomProperties extends Pick<Language, '$pgettext' | '$ngettext' | '$npgettext'> {
    $language: Language
    $router: Router
    $route: RouteLocation

    $gettext: <TString extends string>(msgid: TString, parameters?: Record<string, string | number>, disableEscaping?: boolean) => string

    lazyRenderMarkdown: (markdown: string) => Promise<string>
  }
}
