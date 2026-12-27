package br.com.pedimova.masterdata;

import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.core.domain.JavaCall.Predicates.target;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.core.domain.properties.HasName.Predicates.name;
import static com.tngtech.archunit.core.domain.properties.HasName.Predicates.nameStartingWith;
import static com.tngtech.archunit.core.domain.properties.HasOwner.Predicates.With.owner;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import jakarta.persistence.Entity;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import org.springframework.data.repository.Repository;

/*
 * The rules of the code organization (decision record 0007), checked on the
 * compiled classes. The layers talk through public classes, so the compiler
 * lets any class reach any other; these tests are what keeps them apart.
 * The packages are written in full: a pattern such as "..domain.." would
 * also take in Spring's own org.springframework.data.domain.
 */
class ArchitectureTests {

	private static JavaClasses classes;

	@BeforeAll
	static void importTheClassesOfTheService() {
		classes = new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
			.importPackages("br.com.pedimova.masterdata");
	}

	// api calls domain; infrastructure implements what domain declares; core
	// serves every layer and knows none. infrastructure is optional because
	// the service has no adapter yet.
	@Test
	void layersDependInOneDirection() {
		layeredArchitecture().consideringOnlyDependenciesInLayers()
			.layer("api")
			.definedBy("br.com.pedimova.masterdata.api..")
			.layer("domain")
			.definedBy("br.com.pedimova.masterdata.domain..")
			.optionalLayer("infrastructure")
			.definedBy("br.com.pedimova.masterdata.infrastructure..")
			.layer("core")
			.definedBy("br.com.pedimova.masterdata.core..")
			.whereLayer("api")
			.mayNotBeAccessedByAnyLayer()
			.whereLayer("domain")
			.mayOnlyBeAccessedByLayers("api", "infrastructure")
			.whereLayer("infrastructure")
			.mayNotBeAccessedByAnyLayer()
			.whereLayer("core")
			.mayOnlyBeAccessedByLayers("api", "domain", "infrastructure")
			.check(classes);
	}

	@Test
	void apiReachesTheDatabaseOnlyThroughServices() {
		noClasses().that()
			.resideInAPackage("br.com.pedimova.masterdata.api..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("br.com.pedimova.masterdata.domain.repository..")
			.because("the services hold the transactions and the rules of each operation")
			.check(classes);
	}

	@Test
	void responseModelsCarryNoEntities() {
		noClasses().that()
			.resideInAPackage("br.com.pedimova.masterdata.api.model..")
			.should()
			.dependOnClassesThat()
			.areAnnotatedWith(Entity.class)
			.because("the assemblers copy what the client sees, so the tables can change without the API")
			.check(classes);
	}

	@Test
	void domainKnowsNothingOfHttp() {
		noClasses().that()
			.resideInAPackage("br.com.pedimova.masterdata.domain..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("org.springframework.web..", "org.springframework.http..")
			.because("statuses and responses belong to the api layer")
			.check(classes);
	}

	// RN17: only what was never used is deleted. The repositories inherit delete
	// methods from Spring Data, which look at nothing; none is called. The one
	// that is, deleteUnused, checks the use and the version in its own WHERE.
	@Test
	void nothingIsDeletedWithoutLookingAtItsUse() {
		noClasses().should()
			.callMethodWhere(target(nameStartingWith("delete")).and(target(not(name("deleteUnused"))))
				.and(target(owner(assignableTo(Repository.class)))))
			.because("a record already used is deactivated, never deleted (RN17)")
			.check(classes);
	}

}
