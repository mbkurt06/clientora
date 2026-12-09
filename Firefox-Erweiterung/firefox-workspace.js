/* Profile edition: no container creation, tracking or tab replacement. The main
 * extension has no customer browser context. Customer panels are a separate
 * scoped viewer extension and cannot call the management native host. */
async function ffWindowContexts(){return {}}
async function ffBindings(){return {}}
async function ffSyncClientContainers(){return false}
async function ffContext(){return null}
async function ffOpenWorkspace(){throw Error('Use native Firefox profile launcher')}
async function ffOpenPanelSite(){throw Error('No customer profile bound')}
async function ffNewClientTab(){throw Error('No customer profile bound')}
