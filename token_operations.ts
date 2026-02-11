import {
  Connection,
  PublicKey,
  Keypair,
  clusterApiUrl,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import {
  TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddress,
  getMint,
  createBurnInstruction,
  createFreezeAccountInstruction,
  createThawAccountInstruction,
  transfer,
  burn,
  freezeAccount,
  thawAccount,
  closeAccount,
  createMint,
  mintTo,
} from '@solana/spl-token';
import { Metaplex } from '@metaplex-foundation/js';

interface TokenPermissions {
  canMint: boolean;
  canFreeze: boolean;
  isOwner: boolean;
  isFrozen: boolean;
}

export class TokenOperations {
  private connection: Connection;
  private keypair: Keypair;

  constructor(keypair: Keypair, network: 'devnet' | 'mainnet-beta' = 'mainnet-beta') {
    this.connection = new Connection(clusterApiUrl(network));
    this.keypair = keypair;
  }

  async checkTokenPermissions(tokenAddress: string): Promise<TokenPermissions> {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const mintInfo = await getMint(
        this.connection,
        tokenPublicKey,
        'confirmed',
        TOKEN_PROGRAM_ID
      );

      const associatedAddress = await getAssociatedTokenAddress(
        tokenPublicKey,
        this.keypair.publicKey
      );

      let tokenAccount;
      try {
        tokenAccount = await getAccount(
          this.connection,
          associatedAddress,
          'confirmed',
          TOKEN_PROGRAM_ID
        );
      } catch (e) {
        tokenAccount = null;
      }

      const permissions: TokenPermissions = {
        canMint: mintInfo.mintAuthority?.equals(this.keypair.publicKey) || false,
        canFreeze: mintInfo.freezeAuthority?.equals(this.keypair.publicKey) || false,
        isOwner: tokenAccount?.owner.equals(this.keypair.publicKey) || false,
        isFrozen: tokenAccount?.isFrozen || false
      };

      console.log('\\nToken Permissions:');
      console.log('Can Mint Tokens:', permissions.canMint);
      console.log('Can Freeze Accounts:', permissions.canFreeze);
      console.log('Is Token Owner:', permissions.isOwner);
      console.log('Account is Frozen:', permissions.isFrozen);

      return permissions;
    } catch (error) {
      console.error('Error checking permissions:', error);
      throw error;
    }
  }

  async transferTokens(
    tokenAddress: string,
    recipientAddress: string,
    amount: number
  ) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const recipient = new PublicKey(recipientAddress);

      const sourceAta = await getAssociatedTokenAddress(
        tokenPublicKey,
        this.keypair.publicKey
      );

      const destinationAta = await getAssociatedTokenAddress(
        tokenPublicKey,
        recipient
      );

      const signature = await transfer(
        this.connection,
        this.keypair,
        sourceAta,
        destinationAta,
        this.keypair.publicKey,
        amount
      );

      console.log('Transfer successful! Signature:', signature);
      return signature;
    } catch (error) {
      console.error('Error transferring tokens:', error);
      throw error;
    }
  }

  async burnTokens(tokenAddress: string, amount: number) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const associatedAddress = await getAssociatedTokenAddress(
        tokenPublicKey,
        this.keypair.publicKey
      );

      const signature = await burn(
        this.connection,
        this.keypair,
        associatedAddress,
        tokenPublicKey,
        this.keypair.publicKey,
        amount
      );

      console.log('Burn successful! Signature:', signature);
      return signature;
    } catch (error) {
      console.error('Error burning tokens:', error);
      throw error;
    }
  }

  async freezeTokenAccount(tokenAddress: string, accountToFreeze: string) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const accountPublicKey = new PublicKey(accountToFreeze);

      const signature = await freezeAccount(
        this.connection,
        this.keypair,
        accountPublicKey,
        tokenPublicKey,
        this.keypair.publicKey
      );

      console.log('Account frozen! Signature:', signature);
      return signature;
    } catch (error) {
      console.error('Error freezing account:', error);
      throw error;
    }
  }

  async thawTokenAccount(tokenAddress: string, accountToThaw: string) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const accountPublicKey = new PublicKey(accountToThaw);

      const signature = await thawAccount(
        this.connection,
        this.keypair,
        accountPublicKey,
        tokenPublicKey,
        this.keypair.publicKey
      );

      console.log('Account thawed! Signature:', signature);
      return signature;
    } catch (error) {
      console.error('Error thawing account:', error);
      throw error;
    }
  }

  async closeTokenAccount(tokenAddress: string) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const associatedAddress = await getAssociatedTokenAddress(
        tokenPublicKey,
        this.keypair.publicKey
      );

      const signature = await closeAccount(
        this.connection,
        this.keypair,
        associatedAddress,
        this.keypair.publicKey,
        this.keypair.publicKey
      );

      console.log('Account closed! Signature:', signature);
      return signature;
    } catch (error) {
      console.error('Error closing account:', error);
      throw error;
    }
  }

  async getTokenInfo(tokenAddress: string) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const mintInfo = await getMint(
        this.connection,
        tokenPublicKey,
        'confirmed',
        TOKEN_PROGRAM_ID
      );

      console.log('\\nToken Info:');
      console.log('Supply:', mintInfo.supply.toString());
      console.log('Decimals:', mintInfo.decimals);
      console.log('Freeze Authority:', mintInfo.freezeAuthority?.toBase58() || 'None');
      console.log('Mint Authority:', mintInfo.mintAuthority?.toBase58() || 'None');

      return mintInfo;
    } catch (error) {
      console.error('Error getting token info:', error);
      throw error;
    }
  }

  async getTokenBalance(tokenAddress: string) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const associatedAddress = await getAssociatedTokenAddress(
        tokenPublicKey,
        this.keypair.publicKey
      );

      const tokenAccount = await getAccount(
        this.connection,
        associatedAddress,
        'confirmed',
        TOKEN_PROGRAM_ID
      );

      console.log('\\nToken Balance:', tokenAccount.amount.toString());
      return tokenAccount.amount;
    } catch (error) {
      console.error('Error getting token balance:', error);
      throw error;
    }
  }

  async getTokenMetadata(tokenAddress: string) {
    try {
      const metaplex = new Metaplex(this.connection);
      const mint = new PublicKey(tokenAddress);
      const nft = await metaplex.nfts().findByMint({ mintAddress: mint });

      console.log('Token Metadata:');
      console.log('Name:', nft.name);
      console.log('Symbol:', nft.symbol);
      console.log('URI:', nft.uri);
      if (nft.creators) {
        console.log('Creators:');
        nft.creators.forEach((creator) => {
          console.log(`- ${creator.address.toBase58()} (Share: ${creator.share}%)`);
        });
      }

      return nft;
    } catch (error) {
      console.error('Error getting token metadata:', error);
      throw error;
    }
  }

  async getLargestTokenHolders(tokenAddress: string, limit: number = 10) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      const accounts = await this.connection.getProgramAccounts(TOKEN_PROGRAM_ID, {
        filters: [
          {
            dataSize: 165,
          },
          {
            memcmp: {
              offset: 0,
              bytes: tokenPublicKey.toBase58(),
            },
          },
        ],
      });

      const holders = accounts
        .map((account) => ({
          address: account.pubkey.toBase58(),
          amount: Number(account.account.data.readBigInt64LE(64)),
        }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, limit);

      console.log('Largest Token Holders:');
      holders.forEach((holder, index) => {
        console.log(`${index + 1}. Address: ${holder.address}, Amount: ${holder.amount}`);
      });

      return holders;
    } catch (error) {
      console.error('Error getting token holders:', error);
      throw error;
    }
  }

  async analyzeWalletTokenStatus(tokenAddress: string) {
    try {
      const tokenPublicKey = new PublicKey(tokenAddress);
      
      // Get token info
      const mintInfo = await getMint(
        this.connection,
        tokenPublicKey,
        'confirmed',
        TOKEN_PROGRAM_ID
      );

      console.log('\\n=== Wallet Token Analysis ===');
      console.log('Token:', tokenAddress);
      console.log('Decimals:', mintInfo.decimals);

      // Check if ATA exists and get balance
      const associatedAddress = await getAssociatedTokenAddress(
        tokenPublicKey,
        this.keypair.publicKey
      );

      console.log('\\n1. Token Account Status:');
      try {
        const tokenAccount = await getAccount(
          this.connection,
          associatedAddress,
          'confirmed',
          TOKEN_PROGRAM_ID
        );

        const actualBalance = Number(tokenAccount.amount) / Math.pow(10, mintInfo.decimals);
        console.log('✓ Token Account exists');
        console.log(`✓ Balance: ${actualBalance} tokens`);
        console.log(`  (${tokenAccount.amount} base units)`);

        // Check if account can be closed
        if (tokenAccount.amount === BigInt(0)) {
          console.log('✓ Account is empty and can be closed to recover rent');
          const rentCost = await this.connection.getMinimumBalanceForRentExemption(165);
          console.log(`  Recoverable rent: ${rentCost / LAMPORTS_PER_SOL} SOL`);
        } else {
          console.log('✗ Account has tokens and cannot be closed');
        }

        // Check delegate
        if (tokenAccount.delegate) {
          console.log('\\n2. Delegation Status:');
          console.log('✓ Has active delegate:', tokenAccount.delegate.toBase58());
          console.log('  Delegated amount:', 
            Number(tokenAccount.delegatedAmount) / Math.pow(10, mintInfo.decimals), 'tokens');
        } else {
          console.log('\\n2. Delegation Status:');
          console.log('✓ No active delegate');
          console.log('✓ Can delegate authority to other addresses');
        }

        // Show possible actions
        console.log('\\n3. Available Actions:');
        if (tokenAccount.amount > BigInt(0)) {
          console.log('✓ Can transfer up to', actualBalance, 'tokens');
          console.log('✓ Can burn up to', actualBalance, 'tokens');
        } else {
          console.log('✗ Cannot transfer (no tokens)');
          console.log('✗ Cannot burn (no tokens)');
        }

        // Check if frozen
        if (tokenAccount.isFrozen) {
          console.log('✗ Account is frozen - cannot transfer or burn');
        }

      } catch (e) {
        console.log('✗ No Token Account exists yet');
        console.log('✓ Can create new Token Account (ATA)');
        const rentCost = await this.connection.getMinimumBalanceForRentExemption(165);
        console.log(`  Required rent: ${rentCost / LAMPORTS_PER_SOL} SOL`);
      }

      // Check wallet SOL balance for fees
      const solBalance = await this.connection.getBalance(this.keypair.publicKey);
      console.log('\\n4. Wallet Status:');
      console.log(`SOL Balance: ${solBalance / LAMPORTS_PER_SOL} SOL`);
      if (solBalance > 0.001 * LAMPORTS_PER_SOL) {
        console.log('✓ Has enough SOL for transaction fees');
      } else {
        console.log('✗ Low SOL balance - may not be able to pay transaction fees');
      }

    } catch (error) {
      console.error('Error analyzing wallet:', error);
      throw error;
    }
  }
}

const getNetwork = (): 'devnet' | 'mainnet-beta' => {
  const value = process.env.SOLANA_NETWORK;
  return value === 'devnet' ? 'devnet' : 'mainnet-beta';
};

// Example usage:
const main = async () => {
  const tokenAddress = process.env.TOKEN_ADDRESS;
  if (!tokenAddress) {
    console.error('Missing TOKEN_ADDRESS. Set it in your environment before running.');
    process.exit(1);
  }

  // For demonstration this uses a generated keypair.
  // Replace with a loaded keypair when running real operations.
  const keypair = Keypair.generate();
  const tokenOps = new TokenOperations(keypair, getNetwork());

  try {
    console.log('=== Token Contract Information ===');
    await tokenOps.getTokenInfo(tokenAddress);
    await tokenOps.analyzeWalletTokenStatus(tokenAddress);
  } catch (error) {
    console.error('Error:', error);
  }
};

if (require.main === module) {
  main().catch(console.error);
}
