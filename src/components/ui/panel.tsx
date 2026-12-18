import type { ReactNode } from "react";
import Link from "next/link";

export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Upcoming({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <h1>{title}</h1>
      <Panel title="Dalam pengembangan">
        <p>{children}</p>
        <Link className="back" href="/">
          Kembali ke ringkasan
        </Link>
      </Panel>
    </>
  );
}
