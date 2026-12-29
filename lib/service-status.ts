// Set explicitly during planned maintenance; normal deployments keep the directory available.
export const directoryOffline = process.env.NEXT_PUBLIC_DIRECTORY_OFFLINE === "true";
