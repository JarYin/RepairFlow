import { AccessForm } from "./access-form";

export default async function AccessPage({
  params,
}: PageProps<"/s/[shopSlug]/access">) {
  const { shopSlug } = await params;
  return <AccessForm shopSlug={shopSlug} />;
}
