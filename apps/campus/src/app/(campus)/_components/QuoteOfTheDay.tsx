// Frase del día del campus. Las frases se editan desde admin → Inicio del
// campus (una lista por grupo); la del día se elige en la página con
// pickDailyQuote de @home/services/campusHome.
export default function QuoteOfTheDay({ text }: { text: string }) {
  return (
    <div className="mt-6 pt-6 border-t border-cream-deep flex items-start gap-3">
      <span className="font-serif text-3xl text-terra leading-none -mt-1">“</span>
      <p className="font-serif text-lg md:text-xl italic text-ink leading-snug">{text}</p>
    </div>
  );
}
