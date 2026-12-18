export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center px-6 py-16 sm:px-12">
      <p className="mb-6 flex items-center gap-3 font-mono text-sm text-accent">
        <span aria-hidden="true" className="flex items-end gap-1">
          <span className="h-2 w-1.5 rounded-sm bg-current" />
          <span className="h-4 w-1.5 rounded-sm bg-current" />
          <span className="h-6 w-1.5 rounded-sm bg-current" />
        </span>
        SEMIGAP / V2.0
      </p>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">
        Semigap Study Tracker
      </h1>
      <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted">
        Versi web sedang dikembangkan. Untuk saat ini, kamu masih bisa
        mencatat sesi belajar lewat aplikasi CLI.
      </p>
      <a
        href="https://github.com/zerythius/semigap-study-tracker/tree/main#readme"
        className="mt-8 w-fit rounded-lg bg-accent px-5 py-3 font-medium text-background transition-colors hover:bg-lime-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        Buka panduan CLI <span aria-hidden="true">↗</span>
      </a>
    </main>
  );
}
