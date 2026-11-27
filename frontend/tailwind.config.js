export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: 'var(--brand, #FB923C)',
        ink: '#111827',
        soft: '#F7F8FA',
        free: '#16A34A',
        occ: '#FB923C',
        pend: '#EF4444',
        paid: '#94A3B8',
      },
      fontFamily: {
        heading: ['Poppins', 'Inter', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15,23,42,.04), 0 4px 14px rgba(15,23,42,.04)',
        float: '0 10px 30px rgba(15,23,42,.12)',
      },
    },
  },
  plugins: [],
};
