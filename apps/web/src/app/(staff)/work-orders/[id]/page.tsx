import { WorkOrderView } from "./work-order-view";

export default async function WorkOrderPage({
  params,
  searchParams,
}: PageProps<"/work-orders/[id]">) {
  const { id } = await params;
  const { failedPhotos } = await searchParams;
  return <WorkOrderView id={id} failedPhotos={Number(failedPhotos ?? 0)} />;
}
