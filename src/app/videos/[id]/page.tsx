import { Suspense } from "react";
import { VideoScreen } from "@/components/video/VideoScreen";

export default function VideoRoute({ params }: PageProps<"/videos/[id]">) {
  return (
    <Suspense fallback={<div className="vp-page" />}>
      <VideoScreen params={params} />
    </Suspense>
  );
}
