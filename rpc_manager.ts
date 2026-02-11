import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  clusterApiUrl,
} from '@solana/web3.js';
import * as fs from 'fs';
import axios from 'axios';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

interface RPCStats {
  timestamp: string;
  slot: number;
  blockHeight: number;
  transactionCount: number;
  votingNodes: number;
  systemLoad: {
    cpu: number;
    memory: number;
    disk: number;
  };
}

class RPCManager {
  private connection: Connection;
  private stats: RPCStats[] = [];
  private statsFile = 'rpc_stats.json';
  private rpcUrl: string;

  constructor(rpcUrl: string) {
    this.rpcUrl = rpcUrl;
    this.connection = new Connection(rpcUrl, 'confirmed');
    this.loadStats();
  }

  private loadStats() {
    try {
      if (fs.existsSync(this.statsFile)) {
        this.stats = JSON.parse(fs.readFileSync(this.statsFile, 'utf-8'));
      }
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  }

  private saveStats() {
    try {
      fs.writeFileSync(this.statsFile, JSON.stringify(this.stats, null, 2));
    } catch (error) {
      console.error('Error saving stats:', error);
    }
  }

  private async getSystemStats(): Promise<{ cpu: number; memory: number; disk: number }> {
    try {
      // Get CPU usage
      const { stdout: cpuInfo } = await execAsync("grep 'cpu ' /proc/stat | awk '{usage=($2+$4)*100/($2+$4+$5)} END {print usage}'");
      const cpu = parseFloat(cpuInfo);

      // Get memory usage
      const { stdout: memInfo } = await execAsync("free | grep Mem | awk '{print $3/$2 * 100.0}'");
      const memory = parseFloat(memInfo);

      // Get disk usage
      const { stdout: diskInfo } = await execAsync("df /home/solana/ledger | tail -1 | awk '{print $5}' | sed 's/%//'");
      const disk = parseFloat(diskInfo);

      return { cpu, memory, disk };
    } catch (error) {
      console.error('Error getting system stats:', error);
      return { cpu: 0, memory: 0, disk: 0 };
    }
  }

  async checkHealth(): Promise<boolean> {
    try {
      const version = await this.connection.getVersion();
      console.log('RPC Version:', version);
      return true;
    } catch (error) {
      console.error('RPC health check failed:', error);
      return false;
    }
  }

  async collectStats() {
    try {
      const [slot, blockHeight, performance, systemStats, voteAccounts] = await Promise.all([
        this.connection.getSlot(),
        this.connection.getBlockHeight(),
        this.connection.getRecentPerformanceSamples(1),
        this.getSystemStats(),
        this.connection.getVoteAccounts(),
      ]);

      const votingNodes = voteAccounts.current.length + voteAccounts.delinquent.length;

      const stats: RPCStats = {
        timestamp: new Date().toISOString(),
        slot,
        blockHeight,
        transactionCount: performance[0]?.numTransactions || 0,
        votingNodes,
        systemLoad: systemStats,
      };

      this.stats.push(stats);
      this.saveStats();

      console.log('\nRPC Node Statistics:');
      console.log('Current Slot:', stats.slot);
      console.log('Block Height:', stats.blockHeight);
      console.log('Recent Transactions:', stats.transactionCount);
      console.log('Voting Nodes:', stats.votingNodes);
      console.log('\nSystem Load:');
      console.log('CPU Usage:', stats.systemLoad.cpu.toFixed(2) + '%');
      console.log('Memory Usage:', stats.systemLoad.memory.toFixed(2) + '%');
      console.log('Disk Usage:', stats.systemLoad.disk.toFixed(2) + '%');

    } catch (error) {
      console.error('Error collecting stats:', error);
    }
  }

  async monitorCatchup() {
    try {
      const slot = await this.connection.getSlot();
      const highestSlot = await this.connection.getSlot('finalized');
      const behind = highestSlot - slot;

      console.log('\nCatchup Status:');
      console.log('Current Slot:', slot);
      console.log('Highest Known Slot:', highestSlot);
      console.log('Slots Behind:', behind);

      return behind;
    } catch (error) {
      console.error('Error monitoring catchup:', error);
      return -1;
    }
  }

  async testRPCMethods() {
    const methods = [
      'getVersion',
      'getSlot',
      'getBlockHeight',
      'getRecentBlockhash',
      'getSupply',
      'getInflationRate',
    ];

    console.log('\nTesting RPC Methods:');
    
    for (const method of methods) {
      try {
        const start = Date.now();
        // @ts-ignore
        await this.connection[method]();
        const duration = Date.now() - start;
        console.log(`✓ ${method}: ${duration}ms`);
      } catch (error) {
        console.log(`✗ ${method}: Failed`);
      }
    }
  }

  async compareWithPublicRPC() {
    const publicRPC = new Connection(clusterApiUrl('mainnet-beta'));
    
    try {
      const [localSlot, publicSlot] = await Promise.all([
        this.connection.getSlot(),
        publicRPC.getSlot(),
      ]);

      console.log('\nRPC Comparison:');
      console.log('Local RPC Slot:', localSlot);
      console.log('Public RPC Slot:', publicSlot);
      console.log('Difference:', Math.abs(localSlot - publicSlot), 'slots');
    } catch (error) {
      console.error('Error comparing RPCs:', error);
    }
  }
}

// Example usage
const main = async () => {
  // Replace with your RPC URL
  const rpcUrl = process.env.SOLANA_RPC_URL || 'http://localhost:8899';
  const manager = new RPCManager(rpcUrl);

  console.log('Starting RPC Node Manager...');
  console.log('RPC URL:', rpcUrl);

  // Initial health check
  const isHealthy = await manager.checkHealth();
  if (!isHealthy) {
    console.error('RPC node is not healthy!');
    process.exit(1);
  }

  // Run initial tests
  await manager.testRPCMethods();
  await manager.compareWithPublicRPC();

  // Start monitoring loop
  console.log('\nStarting monitoring loop...');
  setInterval(async () => {
    await manager.collectStats();
    await manager.monitorCatchup();
  }, 60000); // Every minute
};

if (require.main === module) {
  main().catch(console.error);
}

export { RPCManager }; 
