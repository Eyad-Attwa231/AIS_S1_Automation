/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Official UI Standards Palette
        primary: {
          DEFAULT: '#16324F',
          hover: '#102438',
          light: '#234970',
        },
        secondary: {
          DEFAULT: '#267C83',
          hover: '#1E6268',
          light: '#359DA6',
        },
        background: '#F4F7FA',
        surface: '#FFFFFF',
        text: {
          DEFAULT: '#263445',
          muted: '#64748B',
        },
        border: '#E2E8F0',
        success: {
          DEFAULT: '#16A34A',
          light: '#DCFCE7',
          dark: '#14532D',
        },
        warning: {
          DEFAULT: '#D97706',
          light: '#FEF3C7',
          dark: '#78350F',
        },
        danger: {
          DEFAULT: '#DC2626',
          light: '#FEE2E2',
          dark: '#7F1D1D',
        },
        info: {
          DEFAULT: '#2563EB',
          light: '#DBEAFE',
          dark: '#1E3A8A',
        },
        dirty: {
          DEFAULT: '#B45309',
          light: '#FFEDD5',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Cairo', 'sans-serif'],
        arabic: ['Cairo', 'sans-serif'],
        english: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
