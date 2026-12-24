import { InlineLoading } from "@carbon/react";
import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { useAuthorization } from "@moh-sso/auth";
import { useGetApplicationManifestRuntimeQuery } from "@/app/systems/api/application-manifests.api";
import type { MicrofrontendLifecycle } from "@moh-sso/microfrontend";
import { ErrorState } from "@moh-sso/ui";
import { moduleNavigationFor } from "./moduleNavigation";
import { SingleSpaApp } from "./SingleSpaApp";

/** The hosted module at its own route, /apps/extensions/<clientId>. */
export function ManifestApplication() {
  const { clientId = "" } = useParams();
  return <HostedModule clientId={clientId} />;
}

type HostedModuleProps = {
  /** The application's Keycloak client ID, its manifest's metadata.id. */
  clientId: string;
  /**
   * Where the module is mounted, when not at its manifest route: another
   * application's page, such as Health BI as the Data & Statistics home page.
   * The module then gets no `navigation`, since the panel belongs to that application.
   */
  basename?: string;
};

/** A hosted module from its application manifest, mounted at its route or at `basename`. */
export function HostedModule({ clientId, basename }: HostedModuleProps) {
  const { data, isFetching, isError, refetch } = useGetApplicationManifestRuntimeQuery(clientId, {
    refetchOnMountOrArgChange: true,
  });
  // An unexpected reply must not take the rest of the portal down with it.
  const entryUrl = data?.launch?.entryUrl;
  const config = data?.launch?.config;
  const route = data?.launch?.route;
  // With the portal's side navigation off for this application, the module gets no
  // `navigation` and keeps its own menu, as it does in portals without that prop.
  const { accessibleSystems } = useAuthorization();
  const portalNavigation =
    accessibleSystems.find((system) => system.clientId === clientId)?.displayInSideNav !== false;
  const navigation = useMemo(
    () =>
      route && portalNavigation && !basename ? moduleNavigationFor(clientId, route) : undefined,
    [clientId, route, portalNavigation, basename],
  );
  const loader = useMemo(
    () => async (): Promise<MicrofrontendLifecycle> => {
      if (!entryUrl) throw new Error("The application entry URL is unavailable.");
      const lifecycle: Partial<MicrofrontendLifecycle> = await import(/* @vite-ignore */ entryUrl);
      if (
        typeof lifecycle.bootstrap !== "function" ||
        typeof lifecycle.mount !== "function" ||
        typeof lifecycle.unmount !== "function"
      ) {
        throw new Error("The application must export bootstrap, mount and unmount functions.");
      }
      return lifecycle as MicrofrontendLifecycle;
    },
    [entryUrl],
  );

  if (isFetching) return <InlineLoading description="Checking application access…" />;
  if (
    isError ||
    !data?.launch ||
    data.launch.mode !== "microfrontend" ||
    data.launch.route !== `/apps/extensions/${clientId}` ||
    !data.launch.appName
  ) {
    return (
      <ErrorState
        title="Application unavailable"
        description="This application is unavailable or your account does not have access."
        primaryAction={{ label: "Retry", onClick: refetch }}
      />
    );
  }

  return (
    <SingleSpaApp
      key={`${clientId}:${entryUrl}:${basename ?? ""}`}
      appName={data.launch.appName}
      basename={basename ?? data.launch.route}
      apiBaseUrl={config?.apiBaseUrl}
      config={config}
      lifecycles={loader}
      navigation={navigation}
      orchestrate={false}
    />
  );
}
