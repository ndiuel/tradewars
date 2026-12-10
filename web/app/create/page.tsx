import { CreateTournamentForm } from "@/components/create-tournament-form";
import { SectionHeading } from "@/components/section-heading";

export default function CreatePage() {
  return (
    <div className="mx-auto max-w-7xl px-5 py-12 lg:px-8">
      <SectionHeading
        eyebrow="Organiser tools"
        title="Create a tournament"
        description="Configure the competition once. The Aiken validator enforces entry fees, participant limits, payout shares and settlement authority for the whole lifecycle."
      />
      <div className="mt-8">
        <CreateTournamentForm />
      </div>
    </div>
  );
}
