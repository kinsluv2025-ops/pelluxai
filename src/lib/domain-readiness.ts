export type DomainHostingStatus = {
  status: string;
  sslStatus: string;
  records: Array<{ type: string; name: string; value: string }>;
  errors: string[];
};

export function domainReadiness(dnsVerified: boolean, published: boolean, hosting: DomainHostingStatus | null) {
  return {
    dnsVerified,
    published,
    hostnameActive: hosting?.status === "active",
    certificateActive: hosting?.sslStatus === "active",
    ready: dnsVerified && published && hosting?.status === "active" && hosting.sslStatus === "active" && hosting.errors.length === 0,
  };
}