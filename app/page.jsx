import PrintScheduler from "./PrintScheduler";
import ServiceWorkerRegistration from "./service-worker-registration";

export default function Home() {
  return (
    <>
      <PrintScheduler />
      <ServiceWorkerRegistration />
    </>
  );
}
