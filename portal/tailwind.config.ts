import type { Config } from 'tailwindcss';
const {
  default: flattenColorPalette,
} = require('tailwindcss/lib/util/flattenColorPalette');

const config: Config = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic':
          'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
      animation: {
        fadeInTopDown: 'fadeInTopDown 1s ease forwards',
        fadeInTopUp: 'fadeInTopUp 1s ease forwards',
        shine: 'shine 0.85s ease-out',
        aurora: 'aurora 60s linear infinite',
        fadeIn: 'fadeIn 1s ease forwards',
      },
      height: {
        'screen-minus-74': 'calc(100vh - 74px)',
        'screen-minus-250': 'calc(100vh - 250px)',
        'screen-minus-310': 'calc(100vh - 310px)',
        'screen-minus-340': 'calc(100vh - 340px)',
      },
      keyframes: {
        fadeIn: {
          '0%': {
            opacity: '0',
          },
          '100%': {
            opacity: '1',
          },
        },
        fadeInTopDown: {
          '0%': {
            opacity: '0',
            transform: 'translateY(-50px)',
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)',
          },
        },
        fadeInTopUp: {
          '0%': {
            opacity: '0',
            transform: 'translateY(10px)',
          },
          '100%': {
            opacity: '1',
            transform: 'translateY(0)',
          },
        },
        shine: {
          '100%': {
            left: '125%',
          },
        },
        aurora: {
          from: {
            backgroundPosition: '50% 50%, 50% 50%',
          },
          to: {
            backgroundPosition: '350% 50%, 350% 50%',
          },
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      fontFamily: {
        sans: ['var(--portal-font)', 'Montserrat', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Portal brand palette (styles/portal-colors.css). Plain hex, so the
        // color-variables plugin below writes the same --portal-* values.
        portal: {
          moon: '#f2f0e8',
          ink: '#0b0c10',
          black: '#000000',
          space: '#0a0a0b',
          dusk: '#151517',
          slate: '#2c2d31',
          silver: '#a6a8ae',
          paper: '#ffffff',
          mist: '#f4f4f6',
          line: '#e6e6e8',
          graphite: '#5c5e66',
        },
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
      },
    },
  },
  plugins: [
    require('tailwindcss-animate'),
    addVariablesForColors,
    // `auto-light:` restyles a dark screen for a device set to light mode,
    // inside an `.auto-theme` element (the `dark:` variant is class-based).
    // A theme picked in the portal (data-theme on <html>) wins over the
    // device's. Inside a `.force-light` element the light look always shows
    // (the Core principles page, which is light whatever the theme).
    ({ addVariant }: any) =>
      addVariant('auto-light', [
        '@media (prefers-color-scheme: light) { :root:not([data-theme=dark]) .auto-theme & }',
        '@media (prefers-color-scheme: light) { :root:not([data-theme=dark]) &.auto-theme }',
        ':root[data-theme=light] .auto-theme &',
        ':root[data-theme=light] &.auto-theme',
        '.force-light &',
      ]),
  ],
};

// This plugin adds each Tailwind color as a global CSS variable, e.g. var(--gray-200).
function addVariablesForColors({ addBase, theme }: any) {
  let allColors = flattenColorPalette(theme('colors'));
  let newVars = Object.fromEntries(
    Object.entries(allColors).map(([key, val]) => [`--${key}`, val]),
  );

  addBase({
    ':root': newVars,
  });
}
export default config;
