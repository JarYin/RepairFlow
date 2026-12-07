import { RecoverForm } from "./recover-form";

export default async function RecoverPage({
  params,
}: PageProps<"/s/[shopSlug]/recover">) {
  const { shopSlug } = await params;
  return <RecoverForm shopSlug={shopSlug} />;
}
