// @ts-ignore
process.removeAllListeners('warning');

// Suppress Node.js warnings
process.env.NODE_NO_WARNINGS = '1';

import {
  Connection,
  PublicKey,
  Keypair,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddress,
} from '@solana/spl-token';
import * as fs from 'fs';

// Suppress specific deprecation warnings
process.on('warning', (warning) => {
  if (warning.name === 'ExperimentalWarning' ||
      warning.message.includes('experimental') ||
      warning.message.includes('DEP0040')) {
    return;
  }
  console.warn(warning.name, warning.message);
});

interface TokenBalance {
  mint: string;
  balance: string;
  decimals: number;
}

interface WalletInfo {
  publicKey: string;
  solBalance: number;
  tokens: TokenBalance[];
  timestamp: string;
}

class RateLimiter {
  private queue: (() => Promise<any>)[] = [];
  private processing = false;
  private lastRequestTime = 0;
  private consecutiveErrors = 0;
  private baseDelay: number;

  constructor(requestsPerSecond: number = 1) {
    this.baseDelay = Math.ceil(1000 / requestsPerSecond);
  }

  async add<T>(task: () => Promise<T>, retries = 3): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        try {
          const result = await this.executeWithBackoff(task, retries);
          this.consecutiveErrors = 0; // Reset error count on success
          resolve(result);
        } catch (error) {
          reject(error);
        }
      });
      this.process();
    });
  }

  private async executeWithBackoff(task: () => Promise<any>, retries: number): Promise<any> {
    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        // Add dynamic delay based on consecutive errors
        const dynamicDelay = this.baseDelay * Math.pow(2, this.consecutiveErrors);
        await this.delay(dynamicDelay);
        
        const result = await task();
        return result;
      } catch (error: any) {
        lastError = error;
        this.consecutiveErrors++;
        
        if (error?.message?.includes('429')) {
          const backoffTime = Math.min(
            this.baseDelay * Math.pow(2, attempt + this.consecutiveErrors),
            30000 // Max 30 second delay
          );
          process.stdout.write(`\nRate limited, waiting ${backoffTime/1000}s..`);
          await this.delay(backoffTime);
          continue;
        }
        throw error;
      }
    }
    throw lastError || new Error('Max retries exceeded');
  }

  private async process() {
    if (this.processing || this.queue.length === 0) return;
    this.processing = true;

    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (task) {
        await task();
      }
      // Always wait between requests
      await this.delay(this.baseDelay);
    }

    this.processing = false;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

class WalletGenerator {
  private connection: Connection;
  private rateLimiter: RateLimiter;
  private currentEndpointIndex = 0;
  private readonly endpoints: string[];

  constructor(rpcUrls: string[] = [], maxRequestsPerSecond: number = 1) {
    this.endpoints = rpcUrls.length > 0 ? rpcUrls : WalletGenerator.getDefaultEndpoints();
    this.connection = new Connection(this.endpoints[0], {
      commitment: 'confirmed',
      confirmTransactionInitialTimeout: 60000,
    });
    this.rateLimiter = new RateLimiter(maxRequestsPerSecond);
  }

  private switchEndpoint() {
    this.currentEndpointIndex = (this.currentEndpointIndex + 1) % this.endpoints.length;
    const newEndpoint = this.endpoints[this.currentEndpointIndex];
    this.connection = new Connection(newEndpoint, {
      commitment: 'confirmed',
      confirmTransactionInitialTimeout: 60000,
    });
    process.stdout.write(`\nSwitching to RPC: ${newEndpoint}\n`);
  }

  async generateAndCheck(): Promise<WalletInfo | null> {
    try {
      // Generate new keypair
      const keypair = Keypair.generate();
      process.stdout.write(`\nChecking wallet: ${keypair.publicKey.toBase58()}`);

      // Check SOL balance with rate limiting
      const solBalance = await this.rateLimiter.add(
        () => this.connection.getBalance(keypair.publicKey)
      ).catch(error => {
        if (error?.message?.includes('429')) {
          this.switchEndpoint();
          throw error; // Re-throw to trigger retry
        }
        throw error;
      });

      process.stdout.write(` (${solBalance / LAMPORTS_PER_SOL} SOL)`);

      // Only check token accounts if there's a SOL balance
      let tokens: TokenBalance[] = [];
      if (solBalance > 0) {
        process.stdout.write(` - Checking tokens...`);
        const tokenAccounts = await this.rateLimiter.add(() =>
          this.connection.getParsedTokenAccountsByOwner(
            keypair.publicKey,
            { programId: TOKEN_PROGRAM_ID }
          )
        );

        tokens = tokenAccounts.value.map(account => {
          const tokenData = account.account.data.parsed.info;
          return {
            mint: tokenData.mint,
            balance: tokenData.tokenAmount.amount,
            decimals: tokenData.tokenAmount.decimals
          };
        });
      }

      // If there's a balance or tokens, save the wallet info
      if (solBalance > 0 || tokens.length > 0) {
        const walletInfo: WalletInfo = {
          publicKey: keypair.publicKey.toBase58(),
          solBalance: solBalance / LAMPORTS_PER_SOL,
          tokens,
          timestamp: new Date().toISOString()
        };

        await this.saveWalletInfo(walletInfo);
        return walletInfo;
      }

      return null;
    } catch (error) {
      if (error instanceof Error) {
        process.stdout.write(` [Error: ${error.message}]`);
      } else {
        process.stdout.write(` [Unknown error]`);
      }
      return null;
    }
  }

  private async saveWalletInfo(walletInfo: WalletInfo) {
    try {
      const dir = './wallets';
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir);
      }

      const filePath = `${dir}/${walletInfo.publicKey}.json`;
      fs.writeFileSync(filePath, JSON.stringify(walletInfo, null, 2));
      process.stdout.write(`\n💎 Found wallet with ${walletInfo.solBalance} SOL and ${walletInfo.tokens.length} tokens!\n`);
      process.stdout.write(`   Saved to: ${filePath}\n`);
    } catch (error) {
      console.error('\nError saving wallet:', error);
    }
  }

  static getDefaultEndpoints(): string[] {
    return [
      'https://api.mainnet-beta.solana.com',
      'https://solana-api.projectserum.com',
      'https://rpc.ankr.com/solana',
      'https://api.metaplex.solana.com',
      'https://api.devnet.solana.com', // Include devnet as fallback
    ];
  }
}

async function main() {
  try {
    process.stdout.write('\x1Bc'); // Clear console
    
    console.log('🚀 Starting Solana Wallet Generator');
    
    // Get RPC endpoints
    const customRpc = process.env.SOLANA_RPC_URL;
    const endpoints = customRpc ? [customRpc] : WalletGenerator.getDefaultEndpoints();
    console.log(`Using ${endpoints.length} RPC endpoints`);
    
    // Create generator with very conservative rate limit
    const generator = new WalletGenerator(endpoints, 1); // 1 request per second
    
    const numWallets = process.env.NUM_WALLETS ? parseInt(process.env.NUM_WALLETS) : 5000;
    console.log(`\nGenerating ${numWallets} wallets...\n`);

    for (let i = 0; i < numWallets; i++) {
      await generator.generateAndCheck();
      // Additional delay between wallet generations
      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    console.log('\n✨ Wallet generation completed!');
    console.log('   Check ./wallets/ for any found wallets');

  } catch (error) {
    console.error('\n❌ Fatal error:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(console.error);
}

export { WalletGenerator, RateLimiter }; 
