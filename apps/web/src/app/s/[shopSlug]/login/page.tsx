import { LoginForm } from "./login-form";

export default async function LoginPage({
  params,
}: PageProps<"/s/[shopSlug]/login">) {
  const { shopSlug } = await params;
  return <LoginForm shopSlug={shopSlug} />;
}
