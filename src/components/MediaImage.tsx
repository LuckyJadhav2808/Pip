import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { loadMediaUrl } from "@/data/media";
import { useApp } from "@/lib/store";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  preferThumb?: boolean;
};

export function MediaImage({ src, alt = "", loading = "lazy", decoding = "async", preferThumb = true, ...rest }: Props) {
  const profileId = useApp((s) => s.profileId);
  const [resolved, setResolved] = useState<string>(() => (src.startsWith("media://") ? "" : src));

  useEffect(() => {
    let alive = true;
    if (!src.startsWith("media://")) {
      setResolved(src);
      return;
    }
    void loadMediaUrl(profileId, src, preferThumb).then((url) => {
      if (alive && url) setResolved(url);
    });
    return () => {
      alive = false;
    };
  }, [profileId, src, preferThumb]);

  if (!resolved) {
    return <div className={`animate-pulse bg-black/5 ${rest.className ?? ""}`} aria-label={alt} />;
  }

  return <img src={resolved} alt={alt} loading={loading} decoding={decoding} {...rest} />;
}
