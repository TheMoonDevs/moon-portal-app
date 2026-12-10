import { IBM_Plex_Mono, Schibsted_Grotesk } from 'next/font/google';

/** The type of the Core principles story (the rest of the portal has its own). */
export const storySans = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '800'],
  variable: '--pol-sans',
});
export const storyMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['500'],
  variable: '--pol-mono',
});
