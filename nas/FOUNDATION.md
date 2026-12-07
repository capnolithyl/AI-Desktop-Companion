# Private Foundation phase 1 (opt-in)
 
The two owner-approved Obsidian files are read on each private chat turn, not imported or copied into a database. No vault content belongs in Git. Only the fixed /guardian.md and /keeper.md paths are read, each bounded to 8 KiB, regular files only, with strict flat frontmatter validation. Both must validate or the turn fails without inference. Both require status: approved, scope: private, retrieval: startup, startup: true and auto_index: false; memory_type is character-foundation or owner-foundation respectively. Do not put credentials in notes.

Enable only with MIKAN_FOUNDATION_ENABLED=1 and MIKAN_INFERENCE_PROVIDER_LOCK=arli. The NAS does not yet implement an approved local inference route. Use the existing Web research Off setting for private Foundation conversations. Auto/Strict chats do not load these notes. A chat that has received Foundations stays private: switching back to public research requires a new conversation. Phase 1 answers with the two notes and ordinary same-chat history in one Arli call, without web tools, Hindsight recall, knowledge tools or background extraction. Ordinary chats retain the existing tools. Private chat history is excluded from cross-chat recall, session summaries and SQLite-to-Hindsight message/summary imports. Explicit owner exports still contain the conversation. This is a prospective boundary, not an erasure of data previously captured or a protection against manually copying text, backing up the vault, or rolling back to software that ignores the privacy marker.

## Beholder deployment

Add the following to the existing host-only compose.registry.yaml under services.mikan, preserving all other settings and the existing /data mount. Use the actual local approved GID and absolute paths, never commit the owner's file contents:

    group_add:
      - "65537"
    environment:
      MIKAN_FOUNDATION_ENABLED: "1"
    volumes:
      - type: bind
        source: /volume1/Marcus/The Dungeon/Private/The Guardian/Guardian - Foundation.md
        target: /guardian.md
        read_only: true
        bind:
          create_host_path: false
      - type: bind
        source: /volume1/Marcus/The Dungeon/Private/The Keeper/Keeper - Foundation.md
        target: /keeper.md
        read_only: true
        bind:
          create_host_path: false

The fixed host ACLs and read-only mounts must be tested first. Existing updater uses the same two Compose files; validate the merged service configuration, not a dump containing secrets. Deploy the reviewed image via the normal managed updater when idle. Do not restart the live container before that. Test a fresh Web Off chat and a separate public chat; confirm Foundation activity shows only counts, no note text, and no Hindsight learning job is created for the private chat. Obsidian may replace a file inode on save, so a single-file bind mount may continue reading the old file. Test actual edits and ACL preservation before promising hot reload; until verified, recreate the container safely after a note replacement. No broad directory mount is introduced in this phase.

Phase 2: scoped original Markdown retrieval, safe private tool routing, public-research separation, and note provenance/coverage. No automatic private indexing or writes.
