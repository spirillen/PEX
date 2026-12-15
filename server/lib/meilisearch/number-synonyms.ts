const NUMBER_WORDS: Record<string, string[]> = {
  en: [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
    'twenty',
    'thirty',
    'forty',
    'fifty',
    'sixty',
    'seventy',
    'eighty',
    'ninety',
    'hundred'
  ],
  fr: [
    'zéro',
    'un',
    'deux',
    'trois',
    'quatre',
    'cinq',
    'six',
    'sept',
    'huit',
    'neuf',
    'dix',
    'onze',
    'douze',
    'treize',
    'quatorze',
    'quinze',
    'seize',
    'dix-sept',
    'dix-huit',
    'dix-neuf',
    'vingt',
    'trente',
    'quarante',
    'cinquante',
    'soixante',
    'soixante-dix',
    'quatre-vingt',
    'quatre-vingt-dix',
    'cent'
  ],
  es: [
    'cero',
    'uno',
    'dos',
    'tres',
    'cuatro',
    'cinco',
    'seis',
    'siete',
    'ocho',
    'nueve',
    'diez',
    'once',
    'doce',
    'trece',
    'catorce',
    'quince',
    'dieciséis',
    'diecisiete',
    'dieciocho',
    'diecinueve',
    'veinte',
    'treinta',
    'cuarenta',
    'cincuenta',
    'sesenta',
    'setenta',
    'ochenta',
    'noventa',
    'cien'
  ],
  de: [
    'null',
    'eins',
    'zwei',
    'drei',
    'vier',
    'fünf',
    'sechs',
    'sieben',
    'acht',
    'neun',
    'zehn',
    'elf',
    'zwölf',
    'dreizehn',
    'vierzehn',
    'fünfzehn',
    'sechzehn',
    'siebzehn',
    'achtzehn',
    'neunzehn',
    'zwanzig',
    'dreißig',
    'vierzig',
    'fünfzig',
    'sechzig',
    'siebzig',
    'achtzig',
    'neunzig',
    'hundert'
  ],
  it: [
    'zero',
    'uno',
    'due',
    'tre',
    'quattro',
    'cinque',
    'sei',
    'sette',
    'otto',
    'nove',
    'dieci',
    'undici',
    'dodici',
    'tredici',
    'quattordici',
    'quindici',
    'sedici',
    'diciassette',
    'diciotto',
    'diciannove',
    'venti',
    'trenta',
    'quaranta',
    'cinquanta',
    'sessanta',
    'settanta',
    'ottanta',
    'novanta',
    'cento'
  ],
  pt: [
    'zero',
    'um',
    'dois',
    'três',
    'quatro',
    'cinco',
    'seis',
    'sete',
    'oito',
    'nove',
    'dez',
    'onze',
    'doze',
    'treze',
    'catorze',
    'quinze',
    'dezasseis',
    'dezassete',
    'dezoito',
    'dezanove',
    'vinte',
    'trinta',
    'quarenta',
    'cinquenta',
    'sessenta',
    'setenta',
    'oitenta',
    'noventa',
    'cem'
  ]
}

const NUMBERS = [ ...Array.from({ length: 21 }, (_, i) => i), 30, 40, 50, 60, 70, 80, 90, 100 ]

const AMBIGUOUS_WORDS = new Set([
  'un',
  'uno',
  'um',
  'once',
  'dos',
  'tres',
  'três',
  'due',
  'sei',
  'neuf',
  'elf',
  'null',
  'cent',
  'cien',
  'cem'
])

// Build Meilisearch synonyms so a number matches its words in many languages: "2" <-> "two" <-> "deux" <-> "zwei"...
export function buildNumberSynonyms (): Record<string, string[]> {
  const groups = new Map<number, Set<string>>()
  const numbersByWord = new Map<string, Set<number>>()

  for (const words of Object.values(NUMBER_WORDS)) {
    words.forEach((word, i) => {
      // Words made of several tokens ("dix-sept") would need a multi word synonym: skip them to keep results relevant
      if (!/^\p{L}+$/u.test(word) || AMBIGUOUS_WORDS.has(word)) return

      const number = NUMBERS[i]

      const group = groups.get(number) ?? new Set<string>()
      group.add(word)
      groups.set(number, group)

      const wordNumbers = numbersByWord.get(word) ?? new Set<number>()
      wordNumbers.add(number)
      numbersByWord.set(word, wordNumbers)
    })
  }

  const synonyms: Record<string, string[]> = {}

  for (const [ number, words ] of groups) {
    // A word used for several numbers in different languages cannot be a reliable synonym
    const terms = [ String(number), ...Array.from(words).filter(w => numbersByWord.get(w)?.size === 1) ]

    for (const term of terms) {
      synonyms[term] = terms.filter(t => t !== term)
    }
  }

  return synonyms
}
