import Link from "next/link";

/* Shown wherever census data is needed but no day file has been built yet. Says so plainly; never shows placeholder numbers. */
export function NoCensus({ what = "this view" }: { what?: string }) {
  return (
    <div className="hd-card text-left" data-testid="no-census">
      <p className="hd-h3 !text-[20px]">No census day is built yet</p>
      <p className="hd-p mt-2 text-subtle">
        {what} needs at least one day file, built by the keeper from the Transfer events of every official stock token. Until
        the first file ships with the site, nothing is shown here rather than placeholder numbers.{" "}
        <Link className="hd-link" href="/method">
          How a day is counted
        </Link>
      </p>
    </div>
  );
}
