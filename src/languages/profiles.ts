export const languages = ['ASL', 'BSL', 'ISL'] as const
export type Language = (typeof languages)[number]

export interface LanguageProfile {
  name: string
  fingerspellingHands: 1 | 2
  framing: string
  referenceTitle: string
  referenceUrl: string
  locale: string
}

export const profiles: Record<Language, LanguageProfile> = {
  ASL: {
    name: 'American Sign Language', fingerspellingHands: 1, locale: 'en-US',
    framing: 'Keep your signing hand in view for fingerspelling. Include both hands and your upper body for two-handed signs.',
    referenceTitle: 'ASL University fingerspelling guide',
    referenceUrl: 'https://www.lifeprint.com/asl101/fingerspelling/fingerspelling.htm',
  },
  BSL: {
    name: 'British Sign Language', fingerspellingHands: 2, locale: 'en-GB',
    framing: 'Keep both hands in view for the two-handed alphabet. Leave space between your hands and the edge of the frame.',
    referenceTitle: 'British Sign fingerspelling chart',
    referenceUrl: 'https://www.british-sign.co.uk/bsl-fingerspelling-alphabet-chart',
  },
  ISL: {
    name: 'Indian Sign Language', fingerspellingHands: 2, locale: 'en-IN',
    framing: 'Frame both hands, shoulders and face for bimanual fingerspelling. Leave room to move across your signing space.',
    referenceTitle: 'ISLRTC visual dictionary',
    referenceUrl: 'https://islrtc.nic.in/isl-dictionary/',
  },
}
