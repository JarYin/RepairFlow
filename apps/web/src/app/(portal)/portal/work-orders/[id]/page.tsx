import { WorkOrderView } from "./work-order-view";

export default async function PortalWorkOrderPage({
  params,
}: PageProps<"/portal/work-orders/[id]">) {
  const { id } = await params;
  return <WorkOrderView id={id} />;
}
