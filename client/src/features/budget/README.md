# Budget frontend feature

The default export from `index.js` renders the monthly Budget route. Hosts can also import `BudgetSettingsTab`, `BudgetOriginNotice`, `IncomeConfigurationDialog`, `BudgetCommandRecovery`, `IncomeReceiptProvider` and `IncomeReceiptAction`. Application routing, global navigation, login and shared visual controls stay with the application shell.

| Directory | Responsibility |
|---|---|
| allocation | Category editing, funding composition, reallocation, deficit and unbudgeted resolution |
| close | Carryover and month-close review and confirmation |
| commands | Registered transport, browser identity and recovery storage, cancellation and recovery notice |
| dashboard | Page composition, month loading and navigation, command lifecycle, overview and loading states |
| forecast | Review, draft and approve the monthly forecast |
| funding | Manual funding and source management |
| history | Reviewed historical correction workflow |
| income | Receipt review and income configuration, including Settings and Transactions integrations |
| navigation | Budget origin and return criteria for cross-domain navigation |
| planning | Recurring initialization and copying a month |
| presentation | Money rendering and month formatting |
| savings | Budget-linked transfers and historical attribution |
| services | Read APIs and registered Budget endpoint functions |
| settings | Budget administration tab and its scoped styles |

The page composes workflow components. `useBudgetMonth` loads the selected month and authoritative previews. `useBudgetActions` prepares user input and coordinates confirmations. The workflow obtains financial decisions from the backend. Keep Hebrew text, RTL, theme variables and the responsive cascade together with their owning component. `dashboard/budget.css` loads the ordered Budget styles.

Feature services and registered transport import the singleton in `client/src/services/httpClient.js`. It owns authenticated Axios interceptors and session behavior. The registered transport binds browser recovery to the actor and original intent. `commands/commandRecovery.js` owns the durable pending-command representation, storage prefix and state transitions across reloads. The global `services/api.js` retains its public Budget exports for existing hosts. Migrate a host to the supported interface before retiring a public export. Feature internals import individual modules directly.

The Transactions navigation adapter forwards only the named Budget-origin helpers while it owns transaction search and navigation. The Settings host owns shared controls. Household reference reads remain with the shared API services.

Vitest discovers feature tests with their owning implementation. Run `npm --prefix client test` and `npm --prefix client run build`. The normal frontend build includes Budget through the shell route, and the Vercel SPA rewrite sends direct navigation to `index.html`. Browser integration tests under `server/test` use loopback authentication and disposable databases. The canonical server architecture suite checks feature imports and cycles across the application. Consult the [approved architecture](../../../../docs/architecture/BUDGET_FILE_ARCHITECTURE_AUDIT.md) before expanding the public interface.
