package br.com.pedimova.masterdata.domain.repository;

import java.util.UUID;

import br.com.pedimova.masterdata.domain.model.Customer;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

/**
 * The customers in the database, as ProductRepository does for products: Spring Data
 * writes the implementation, and JpaSpecificationExecutor runs the filters of the list.
 */
public interface CustomerRepository extends JpaRepository<Customer, UUID>, JpaSpecificationExecutor<Customer> {

}
