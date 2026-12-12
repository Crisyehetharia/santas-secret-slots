import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedSantasSecretSlots = await deploy("SantasSecretSlots", {
    from: deployer,
    log: true,
  });

  console.log(`SantasSecretSlots contract: `, deployedSantasSecretSlots.address);
};
export default func;
func.id = "deploy_santasSecretSlots"; // id required to prevent reexecution
func.tags = ["SantasSecretSlots"];
