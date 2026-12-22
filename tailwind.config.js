/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0F5132', 50:'#EAF3EE', 100:'#D2E5DA', 200:'#A6CBB6', 300:'#6FA98B', 400:'#3F8463', 500:'#0F5132', 600:'#0C4229', 700:'#0A3521', 800:'#072619', 900:'#051A11' },
        cream: { DEFAULT:'#F3EFE4', 50:'#FBF9F3', 100:'#F7F3E9', 200:'#F3EFE4', 300:'#E9E2D1', 400:'#DCD2BB' },
        gold:  { DEFAULT:'#C9A227', soft:'#F5D77F', pale:'#FBEFC7' },
      },
      fontFamily: { sans: ['Almarai','system-ui','sans-serif'] },
      borderRadius: { bento: '24px', xl2: '20px' },
      boxShadow: { bento: '0 10px 30px -18px rgba(15,81,50,0.35)' },
    },
  },
  plugins: [],
}
