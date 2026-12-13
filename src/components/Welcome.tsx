import { ButtonLink, Icon } from "./ui";

export function Welcome() {
  return (
    <main className="safe-bottom flex flex-1 flex-col px-6">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="animate-pop flex h-24 w-24 items-center justify-center rounded-3xl bg-accent text-black">
          <Icon.Check size={48} />
        </div>
        <h1 className="mt-6 text-5xl font-bold tracking-tight">tickbox</h1>
        <p className="mt-3 max-w-60 text-[15px] leading-snug text-muted">
          Pick a series. Take one photo a day. Tick it off.
        </p>
        <div className="mt-8 flex gap-2" aria-hidden>
          {Array.from({ length: 7 }, (_, i) => (
            <div
              key={i}
              className={
                i < 4
                  ? "flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-black"
                  : "h-8 w-8 rounded-lg border border-dashed border-line"
              }
            >
              {i < 4 && <Icon.Check size={16} />}
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3 pb-4">
        <ButtonLink href="/signup">Create account</ButtonLink>
        <ButtonLink href="/login" variant="outline">
          Log in
        </ButtonLink>
      </div>
    </main>
  );
}
