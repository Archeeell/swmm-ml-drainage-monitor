import { Button } from "@/components/ui/button";

export function App() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-sm">
        <h1 className="text-lg font-semibold tracking-tight">
          Drainage Overflow Monitor
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Denpasar / Bali — SWMM Surrogate Dashboard
        </p>
        <div className="mt-4">
          <Button type="button" variant="outline" size="sm" disabled>
            v0.1.0
          </Button>
        </div>
      </div>
    </main>
  );
}
