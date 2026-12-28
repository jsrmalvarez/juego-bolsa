export const WHATSAPP_PHONE = '34711258082'
export const WHATSAPP_MESSAGE =
  'Hola, quiero unirme gratis a la comunidad. Mi email es [email]'
export const YOUTUBE_SUBSCRIBE_URL =
  'https://www.youtube.com/channel/UC0KeXrP7VN5DSVf8a0fR4Lg?sub_confirmation=1'

export function whatsappCommunityUrl(): string {
  return `https://wa.me/${WHATSAPP_PHONE}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`
}

export function achievementShareText(gain: string): string {
  return `He conseguido ${gain} con respecto a Buy & Hold en el Juego de la Bolsa de Financial Transurfing: ${YOUTUBE_SUBSCRIBE_URL}`
}

export function xShareUrl(text: string): string {
  return `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`
}

export function facebookShareUrl(text: string): string {
  const params = new URLSearchParams({
    u: YOUTUBE_SUBSCRIBE_URL,
    quote: text,
  })
  return `https://www.facebook.com/sharer/sharer.php?${params.toString()}`
}
