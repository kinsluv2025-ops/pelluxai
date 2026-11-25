import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Globe, Settings, Shield, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { getMyAdminRoles } from "@/lib/admin.functions";

export function AccountMenu() {
  const roles = useQuery({ queryKey: ["admin-roles"], queryFn: () => getMyAdminRoles(), retry: 2, staleTime: 60_000 });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" aria-label="My account" title="My account"><UserRound className="size-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild><Link to="/settings"><UserRound />Profile & account ID</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/settings"><Settings />Settings</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/settings" hash="domains"><Globe />Domains & DNS records</Link></DropdownMenuItem>
        {(roles.data?.roles.length ?? 0) > 0 && <DropdownMenuItem asChild><Link to="/admin"><Shield />Admin</Link></DropdownMenuItem>}
        {roles.isError && <DropdownMenuItem disabled={roles.isFetching} onSelect={(event) => { event.preventDefault(); void roles.refetch(); }}><Shield />Retry Admin access check</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}