import type { Metadata } from "next";
import { CreateCooperativeForm } from "@/components/platform/create-cooperative-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Create a cooperative" };

/** Create Cooperative (super-admin blueprint 5.3), with an optional institution (D034). */
export default async function CreateCooperativePage() {
  const supabase = await createClient();
  const { data: institutions } = await supabase.from("organizations").select("id, name").order("name");

  return (
    <div className="mx-auto w-full max-w-[560px] px-5 py-8 md:px-8 md:py-10">
      <CreateCooperativeForm institutions={institutions ?? []} />
    </div>
  );
}
