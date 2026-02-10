#!/usr/bin/env node
import { serviceCommand } from './commands/service.js';

export async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    printHelp();
    process.exit(0);
  }

  if (args[0] === '--version' || args[0] === '-v') {
    printVersion();
    process.exit(0);
  }

  const command = args[0];
  const subArgs = args.slice(1);

  switch (command) {
    case 'service':
      await serviceCommand(subArgs);
      break;
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exit(1);
  }
}

function printHelp() {
  console.log(`
bonsai - Autonomous agent runtime

Usage:
  bonsai service <install|uninstall|status>  Manage background service
  bonsai --help                               Show this help
  bonsai --version                            Show version

Commands:
  service install      Install heartbeat scheduler (runs every 60s)
  service uninstall    Remove heartbeat scheduler
  service status       Show service status and last execution
`);
}

function printVersion() {
  console.log('bonsai version 0.1.0');
}

// Only run if this is the main module
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error('Fatal error:', error.message);
    process.exit(1);
  });
}
