/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#16324F',
          dark: '#0f2236',
          light: '#234a71',
        },
        secondary: {
          DEFAULT: '#267C83',
          dark: '#1b5a5f',
          light: '#359aa2',
        },
        background: '#F4F7FA',
        surface: '#FFFFFF',
        text: {
          DEFAULT: '#263445',
          muted: '#64748B',
        },
        border: '#E2E8F0',
        status: {
          available: {
            bg: '#ECFDF5',
            text: '#047857',
            border: '#A7F3D0',
          },
          ready: {
            bg: '#ECFDF5',
            text: '#047857',
            border: '#A7F3D0',
          },
          cleaning: {
            bg: '#EFF6FF',
            text: '#1D4ED8',
            border: '#BFDBFE',
          },
          dirty: {
            bg: '#FFFBEB',
            text: '#B45309',
            border: '#FDE68A',
          },
          maintenance: {
            bg: '#FEF2F2',
            text: '#B91C1C',
            border: '#FECACA',
          },
          occupied: {
            bg: '#EAEFF5',
            text: '#16324F',
            border: '#CBD5E1',
          },
          unknown: {
            bg: '#F1F5F9',
            text: '#64748B',
            border: '#E2E8F0',
          },
        },
      },
      fontFamily: {
        inter: ['Inter', 'sans-serif'],
        cairo: ['Cairo', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
