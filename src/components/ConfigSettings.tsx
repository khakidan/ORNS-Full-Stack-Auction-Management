import { LoadingButton } from "@/components/ui/LoadingButton";
import { Save } from "lucide-react";
import { useConfigSettingsState } from "@/hooks/useConfigSettingsState";
import SetupNewAuctionCard from "./SetupNewAuctionCard";
import AuctionConfigurationCard from "./AuctionConfigurationCard";
import TicketPricingCard from "./TicketPricingCard";
import ArchiveAuctionCard from "./ArchiveAuctionCard";
import PayPalIntegrationCard from "./PayPalIntegrationCard";
import PayPalSweeperStatusCard from "./PayPalSweeperStatusCard";
import AppsScriptVersionsCard from "./AppsScriptVersionsCard";
import ManualCopyDialog from "./ManualCopyDialog";
import BugReportsAdmin from "./BugReportsAdmin";
import UsersAdmin from "./UsersAdmin";
import KeyDatesCard from "./KeyDatesCard";
import ActionHistoryAdmin from "./ActionHistoryAdmin";
import { WorkflowTab, WorkflowTabsShell } from "@/components/WorkflowTabsShell";
import { useAuction } from "@/context/AuctionContext";
import { useAuth } from "@/context/AuthContext";

export default function ConfigSettings() {
  const {
    config,
    setConfig,
    savingSettings,
    isSettingUpNewAuction,
    showManualCopyDialog,
    setShowManualCopyDialog,
    auctionYear,
    isAuctionConfigOpen,
    setIsAuctionConfigOpen,
    handleSetupNewAuction,
    handleSave,
  } = useConfigSettingsState();
  const { auctionState } = useAuction();
  const { can } = useAuth();

  // PayPal and Settings both edit the same `config` draft, so each carries
  // the same Save button.
  const saveButton = (
    <div className="flex flex-col sm:flex-row gap-3 pt-6 pb-6">
      <LoadingButton
        onClick={handleSave}
        loading={savingSettings}
        icon={<Save className="w-5 h-5" />}
        loaderClassName="w-5 h-5"
        className="flex-1 gap-2 h-12 text-md"
      >
        Save Configuration
      </LoadingButton>
    </div>
  );

  const paypalTab = (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <PayPalIntegrationCard config={config} setConfig={setConfig} />
        <PayPalSweeperStatusCard />
      </div>
      {saveButton}
    </div>
  );

  // Like the Dashboard tab: cards sit side by side and each is only as tall
  // as its content (items-start). The two archive cards share a row, and
  // Auction Configuration takes the rest of the last row beside Ticket
  // Pricing (one third).
  const configurationTab = (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <ArchiveAuctionCard config={config} />

        <SetupNewAuctionCard
          isSettingUpNewAuction={isSettingUpNewAuction}
          onRun={handleSetupNewAuction}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2">
          <AuctionConfigurationCard
            config={config}
            setConfig={setConfig}
            isOpen={isAuctionConfigOpen}
            onToggle={() => setIsAuctionConfigOpen(!isAuctionConfigOpen)}
          />
        </div>

        <TicketPricingCard config={config} setConfig={setConfig} />
      </div>

      {saveButton}

      <ManualCopyDialog open={showManualCopyDialog} onOpenChange={setShowManualCopyDialog} auctionYear={auctionYear} />
    </div>
  );

  // Administrators get Configuration, Key Dates, Users and Action History; the
  // PayPal, Apps Script and Bug Reports tabs are Full Administrators'
  // (settings.system - the server refuses their routes to anyone else).
  const system = can("settings.system");
  const tabs: WorkflowTab[] = [
    { value: "configuration", label: "Configuration", content: configurationTab },
    { value: "key_dates", label: "Key Dates", content: <KeyDatesCard /> },
    ...(system ? [
      { value: "paypal", label: "PayPal Integration", content: paypalTab },
      { value: "apps_script", label: "Google Apps Scripts", content: <AppsScriptVersionsCard /> },
      { value: "bug_reports", label: "Bug Reports", content: <BugReportsAdmin /> },
    ] : []),
    ...(can("users.manage") ? [{ value: "users", label: "Users", content: <UsersAdmin /> }] : []),
    { value: "action_history", label: "Action History", content: <ActionHistoryAdmin /> },
  ];

  return (
    <WorkflowTabsShell
      title="Settings"
      description="Auction configuration, PayPal, Apps Script status, and in-app bug reports."
      spreadsheetId=""
      auctionState={auctionState}
      defaultTab="configuration"
      tabs={tabs}
    />
  );
}
