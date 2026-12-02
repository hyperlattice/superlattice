# Superlattice application design

The bot uses the Discord Gateway with the Guilds intent. One process validates configuration, connects to Discord, checks access to the destination channel, and handles slash commands and button clicks. Command registration runs separately and bulk replaces the commands for the chosen scope.

The submit command validates the GitHub link against the configured organization and checks the optional Loom URL. It fetches the original author's GitHub login from the Issues or Pull Requests API. The command sends an embed and action button in a single Discord message and allows mentions only for the author's mapped Discord account and the explicit CC. If GitHub cannot verify the item, the command responds privately and stops before posting.

A button click fetches the current Discord message to check whether it is already handled. The bot serializes updates to each message within the process and disables the button in the same edit that records the actor. Discord stores the result, so it survives a bot restart. Run one bot process per Discord application to preserve this behavior. GitHub reviews and issue state are managed separately in GitHub.
