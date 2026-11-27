export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {
    colors: { brand: 'var(--brand, #EA580C)', ink: '#0F172A', soft: '#F8FAFC', free: '#16A34A', occ: '#EA580C', pend: '#DC2626', paid: '#94A3B8' },
    fontFamily: { heading: ['Poppins', 'sans-serif'], sans: ['Inter', 'sans-serif'] },
    boxShadow: { card: '0 2px 12px rgba(15,23,42,.08)' },
  } },
  plugins: [],
};
