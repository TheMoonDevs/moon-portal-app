import { IBM_Plex_Mono, Schibsted_Grotesk } from 'next/font/google';

/** The type of the Company policies pages. */
export const policySans = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '800'],
  variable: '--pol-sans',
});
export const policyMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['500'],
  variable: '--pol-mono',
});
